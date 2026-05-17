import { nextTestSetup } from 'e2e-utils'
import fs from 'fs'
import path from 'path'

// This test verifies a case when the "proxy.ts" bundle is being traced into the NFT file as "proxy.js".
// As Next.js renames "proxy.js" to "middleware.js" during webpack build, the files in NFT will differ
// from the actual outputs, which will fail for the providers like Vercel that checks for the files in NFT.

describe('proxy-nfc-traced', () => {
  const { next, isTurbopack, isNextStart } = nextTestSetup({
    files: __dirname,
  })

  function getSwcHelperTracePaths(files: string[]) {
    const cjsHelper = files.find((file) =>
      file
        .replace(/\\/g, '/')
        .endsWith('/node_modules/@swc/helpers/cjs/_interop_require_default.cjs')
    )

    expect(cjsHelper).toBeDefined()

    return {
      cjs: cjsHelper,
      esm: cjsHelper!.replace(
        '/cjs/_interop_require_default.cjs',
        '/esm/_interop_require_default.js'
      ),
    }
  }

  // 'middleware.js' won't be traced because Turbopack doesn't bundle all code to .next/server/middleware.js
  if (isNextStart && !isTurbopack) {
    it('should have renamed trace file as middleware instead of proxy', async () => {
      const nfc = JSON.parse(
        fs.readFileSync(
          path.join(next.testDir, '.next/server/middleware.js.nft.json'),
          'utf-8'
        )
      )
      expect(nfc.files).toContain('middleware.js')
      expect(nfc.files).not.toContain('proxy.js')
    })
  }

  if (isNextStart) {
    it('should trace swc helper esm siblings for traced cjs helpers', async () => {
      const traceDir = path.join(next.testDir, '.next/server')
      const nfc = JSON.parse(
        fs.readFileSync(path.join(traceDir, 'middleware.js.nft.json'), 'utf-8')
      )
      const helpers = getSwcHelperTracePaths(nfc.files)

      expect(nfc.files).toContain(helpers.cjs)
      expect(nfc.files).toContain(helpers.esm)
    })
  }

  // Previously, the deployment tests failed because of the traced file name mismatch.
  it('should successfully build and be redirected from proxy', async () => {
    const $ = await next.render$('/home')
    expect($('p').text()).toBe('hello world')
  })
})
