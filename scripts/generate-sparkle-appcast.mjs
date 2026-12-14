import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const parseArgs = (argv) => {
  const args = {}
  for (const item of argv) {
    const match = item.match(/^--([^=]+)(?:=(.*))?$/)
    if (match) args[match[1]] = match[2] ?? 'true'
  }
  return args
}

const args = parseArgs(process.argv.slice(2))
const appDir = path.resolve(args.app || process.cwd())
const releaseDir = path.resolve(args['release-dir'] || path.join(appDir, 'release'))

const readKeyFile = () => {
  const candidates = [
    process.env.AQS_SPARKLE_KEY_FILE,
    os.platform() === 'darwin' ? path.join(os.homedir(), 'Library', 'Application Support', 'AnQiShen', 'sparkle-ed25519.json') : '',
  ].filter(Boolean)
  for (const file of candidates) {
    try {
      if (!fs.existsSync(file)) continue
      const data = JSON.parse(fs.readFileSync(file, 'utf8'))
      if (!process.env.SPARKLE_PUBLIC_ED_KEY && data.publicKey) process.env.SPARKLE_PUBLIC_ED_KEY = String(data.publicKey).trim()
      if (!process.env.SPARKLE_PRIVATE_KEY && data.privateKey) process.env.SPARKLE_PRIVATE_KEY = String(data.privateKey).trim()
      return file
    } catch (error) {
      console.warn(`[sparkle-appcast] key file ignored: ${file}: ${error.message}`)
    }
  }
  return ''
}

const keyFile = readKeyFile()
if (!process.env.SPARKLE_PRIVATE_KEY) {
  console.warn('[sparkle-appcast] SPARKLE_PRIVATE_KEY not set; appcast generation skipped')
  process.exit(0)
}
if (!fs.existsSync(releaseDir)) throw new Error(`Release directory not found: ${releaseDir}`)

const pkg = JSON.parse(fs.readFileSync(path.join(appDir, 'package.json'), 'utf8'))
const requireFromApp = createRequire(path.join(appDir, 'package.json'))
const sparklePath = requireFromApp.resolve('electron-release-kit/sparkle')
const { prepareSparkleSdk, renderAppcast, signArchive } = await import(pathToFileURL(sparklePath).href)

const repositoryRaw = process.env.GITHUB_REPOSITORY || 'luowei_12138/anqishen-admin-console'
const [owner, repo] = repositoryRaw.split('/')
if (!owner || !repo) throw new Error(`Invalid GITHUB_REPOSITORY: ${repositoryRaw}`)
const downloadBase = String(process.env.SPARKLE_DOWNLOAD_URL || '').replace(/\/+$/, '')
if (!downloadBase) throw new Error('SPARKLE_DOWNLOAD_URL is required for appcast generation')

const zips = fs.readdirSync(releaseDir)
  .filter((name) => /\.zip$/i.test(name) && /(mac|arm64|x64|intel)/i.test(name))
if (!zips.length) throw new Error(`No macOS zip artifacts found in ${releaseDir}`)

const sdkRoot = prepareSparkleSdk({
  projectDir: appDir,
  log: (message) => console.log(`[sparkle-appcast] ${message}`),
})

for (const name of zips) {
  const zipPath = path.join(releaseDir, name)
  const arch = /arm64/i.test(name) ? 'arm64' : /x64|intel/i.test(name) ? 'x64' : (process.arch === 'arm64' ? 'arm64' : 'x64')
  const signature = signArchive(zipPath, sdkRoot)
  const text = renderAppcast({
    baseName: pkg.name.replace(/^anqishen-/, 'AnQiShen').replace(/-desktop$/, ''),
    productName: 'AnQiShenAdmin',
    version: pkg.version,
    buildVersion: pkg.version,
    arch,
    length: fs.statSync(zipPath).size,
    signature,
    date: new Date().toUTCString(),
    repository: { owner, repo },
    minimumSystemVersion: '10.15',
    downloadBase,
  })
  const output = path.join(releaseDir, `appcast-${arch}.xml`)
  fs.writeFileSync(output, text, 'utf8')
  console.log(`[sparkle-appcast] wrote ${output}`)
}

if (keyFile) console.log(`[sparkle-appcast] used key file ${keyFile}`)
