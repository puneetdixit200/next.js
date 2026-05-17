import path from 'path'
import fs from 'fs/promises'
import isError from '../lib/is-error'
import { recursiveReadDir } from '../lib/recursive-readdir'

export async function addSwcHelperEsmFiles(
  files: Set<string>,
  traceFileDir: string
): Promise<boolean> {
  const esmFiles = new Set<string>()

  await Promise.all(
    [...files].map(async (file) => {
      const normalizedFile = file.replace(/\\/g, '/')

      if (
        !normalizedFile.endsWith('.cjs') ||
        !/(^|\/)node_modules\/@swc\/helpers\/cjs\//.test(normalizedFile)
      ) {
        return
      }

      // Node can resolve @swc/helpers require() calls to ESM files through
      // package export conditions, so include the sibling helper when present.
      const esmFile = normalizedFile
        .replace(
          /(^|\/)node_modules\/@swc\/helpers\/cjs\//,
          '$1node_modules/@swc/helpers/esm/'
        )
        .replace(/\.cjs$/, '.js')

      try {
        const stats = await fs.stat(path.resolve(traceFileDir, esmFile))
        if (stats.isFile()) {
          esmFiles.add(esmFile)
        }
      } catch (err) {
        if (isError(err) && (err.code === 'ENOENT' || err.code === 'ENOTDIR')) {
          return
        }
        throw err
      }
    })
  )

  for (const file of esmFiles) {
    files.add(file)
  }

  return esmFiles.size > 0
}

async function addSwcHelperEsmFilesToTraceFile(traceFile: string) {
  let traceContent: { version: number; files?: string[] }

  try {
    traceContent = JSON.parse(await fs.readFile(traceFile, 'utf8'))
  } catch (err) {
    if (isError(err) && err.code === 'ENOENT') {
      return
    }
    throw err
  }

  const files = new Set(traceContent.files || [])
  const hasAddedFiles = await addSwcHelperEsmFiles(
    files,
    path.dirname(traceFile)
  )

  if (!hasAddedFiles) {
    return
  }

  await fs.writeFile(
    traceFile,
    JSON.stringify({
      ...traceContent,
      files: [...files].sort(),
    })
  )
}

export async function addSwcHelperEsmFilesToTraceFiles(distDir: string) {
  const traceFiles = [
    path.join(distDir, 'next-server.js.nft.json'),
    path.join(distDir, 'next-minimal-server.js.nft.json'),
  ]
  const serverDir = path.join(distDir, 'server')

  try {
    const serverTraceFiles = await recursiveReadDir(serverDir, {
      pathnameFilter: (pathname) => pathname.endsWith('.nft.json'),
      relativePathnames: false,
    })

    traceFiles.push(...serverTraceFiles)
  } catch (err) {
    if (!isError(err) || err.code !== 'ENOENT') {
      throw err
    }
  }

  await Promise.all(traceFiles.map(addSwcHelperEsmFilesToTraceFile))
}
