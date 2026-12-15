import { test } from 'node:test'
import assert from 'node:assert/strict'
import jwt from 'jsonwebtoken'
import { imagekitConfig, isFileId, parseReelOptions, parseReelSettings, reelCaptionProblem, reelFileProblem, uploadAuth } from './reel.js'

const env = { IMAGEKIT_PUBLIC_KEY: 'public_x', IMAGEKIT_PRIVATE_KEY: 'private_y', IMAGEKIT_URL_ENDPOINT: 'https://ik.imagekit.io/demo/' }

test('imagekitConfig needs all three https settings', () => {
  assert.deepEqual(imagekitConfig(env), { publicKey: 'public_x', privateKey: 'private_y', endpoint: 'https://ik.imagekit.io/demo', origin: 'https://ik.imagekit.io' })
  assert.equal(imagekitConfig({ ...env, IMAGEKIT_PRIVATE_KEY: '' }), null)
  assert.equal(imagekitConfig({ ...env, IMAGEKIT_URL_ENDPOINT: 'http://ik.imagekit.io/demo' }), null)
  assert.equal(imagekitConfig({ ...env, IMAGEKIT_URL_ENDPOINT: 'not a url' }), null)
})

test('uploadAuth signs the folder, file name and no-overwrite rule into a V2 token', () => {
  const config = imagekitConfig(env)
  const auth = uploadAuth(config, 42, 'MOV', 1_000_000_000)
  assert.deepEqual(auth.fields, { fileName: 'reel.mov', folder: '/snarp/reels/u42', useUniqueFileName: 'true', overwriteFile: 'false' })
  assert.equal(auth.uploadUrl, 'https://upload.imagekit.io/api/v2/files/upload')
  const decoded = jwt.verify(auth.token, 'private_y', { algorithms: ['HS256'], clockTimestamp: 1_000_000 })
  assert.deepEqual(decoded, { ...auth.fields, iat: 1_000_000, exp: 1_000_000 + 30 * 60 })
  assert.equal(jwt.decode(auth.token, { complete: true }).header.kid, 'public_x')
  assert.equal(uploadAuth(config, 42, 'exe').fields.fileName, 'reel.mp4')
  assert.equal(JSON.stringify(auth).includes('private_y'), false)
})

test('reelCaptionProblem limits caption length', () => {
  assert.equal(reelCaptionProblem(undefined), '')
  assert.equal(reelCaptionProblem('hello'), '')
  assert.match(reelCaptionProblem('x'.repeat(2201)), /2,200/)
  assert.equal(reelCaptionProblem(5), 'Caption must be text')
})

test('isFileId accepts ImageKit ids only', () => {
  assert.equal(isFileId('6740a1b2c3d4e5f6a7b8c9d0'), true)
  assert.equal(isFileId('../etc'), false)
  assert.equal(isFileId(''), false)
})

test('reelFileProblem only trusts videos in the uploader own reels folder of our endpoint', () => {
  const config = imagekitConfig(env)
  const file = { fileType: 'non-image', mime: 'video/mp4', filePath: '/snarp/reels/u7/a.mp4', url: 'https://ik.imagekit.io/demo/snarp/reels/u7/a.mp4', size: 1000, duration: 30 }
  assert.equal(reelFileProblem(file, config, '7'), '')
  assert.match(reelFileProblem(file, config, '8'), /could not be used/)
  assert.match(reelFileProblem({ ...file, filePath: '/snarp/reels/u77/a.mp4' }, config, '7'), /could not be used/)
  assert.match(reelFileProblem({ ...file, filePath: '/snarp/reels/a.mp4' }, config, '7'), /could not be used/)
  assert.match(reelFileProblem({ ...file, mime: 'image/png', fileType: 'image' }, config, '7'), /MP4/)
  assert.match(reelFileProblem({ ...file, filePath: '/snarp/videos/a.mp4' }, config, '7'), /could not be used/)
  assert.match(reelFileProblem({ ...file, url: 'https://evil.example/a.mp4' }, config, '7'), /could not be used/)
  assert.match(reelFileProblem({ ...file, size: 101 * 1024 * 1024 }, config, '7'), /100 MB/)
  assert.equal(reelFileProblem({ ...file, duration: 600 }, config, '7'), '')
  assert.match(reelFileProblem({ ...file, duration: 1000 }, config, '7'), /15 minutes/)
  assert.match(reelFileProblem(null, config), /could not be found/)
})

test('parseReelOptions trims, crops and filters', () => {
  const { value } = parseReelOptions({ trimStart: '2.5', trimEnd: '20', crop: '{"aspect":"1:1","zoom":5,"x":-1,"y":0.25}', filter: 'warm', audioMuted: 'true', tags: '[3,3,"7"]', altText: '  A  lab  demo ', location: 'Delhi', hideCounts: 'true' }, 60)
  assert.deepEqual(value, { trimStart: 2.5, trimEnd: 20, crop: { aspect: '1:1', zoom: 3, x: 0, y: 0.25 }, filter: 'warm', audioMuted: true, tags: [3, 7], altText: 'A lab demo', location: 'Delhi', hideCounts: true, commentsOff: false })
})

test('parseReelOptions defaults and drops a trim end at the video end', () => {
  const { value } = parseReelOptions({ trimEnd: '59.99' }, 60)
  assert.equal(value.trimStart, 0)
  assert.equal(value.trimEnd, null)
  assert.deepEqual(value.crop, { aspect: 'original', zoom: 1, x: 0.5, y: 0.5 })
  assert.equal(value.filter, 'none')
  assert.equal(value.audioMuted, false)
})

test('parseReelOptions enforces 1 second to 3 minutes', () => {
  assert.match(parseReelOptions({}, 400).error, /3 minutes/)
  assert.equal(parseReelOptions({ trimStart: 100, trimEnd: 280 }, 400).error, undefined)
  assert.match(parseReelOptions({ trimStart: 5, trimEnd: 5.5 }, 60).error, /at least 1 second/)
  assert.match(parseReelOptions({ trimStart: 8, trimEnd: 4 }, 60).error, /after the start/)
  assert.match(parseReelOptions({ trimStart: 59.5 }, 60).error, /past the end/)
})

test('parseReelOptions rejects bad input', () => {
  assert.match(parseReelOptions({ crop: '{bad' }).error, /crop/)
  assert.match(parseReelOptions({ filter: 'sepia2' }).error, /filters/)
  assert.match(parseReelOptions({ tags: '[0]' }).error, /tagged/)
  assert.match(parseReelOptions({ tags: JSON.stringify(Array.from({ length: 21 }, (_, i) => i + 1)) }).error, /20 people/)
  assert.match(parseReelOptions({ altText: 'x'.repeat(301) }).error, /Alt text/)
  assert.match(parseReelOptions({ location: 'x'.repeat(101) }).error, /Location/)
})

test('parseReelSettings only returns what was sent', () => {
  assert.deepEqual(parseReelSettings({ commentsOff: true }).value, { commentsOff: true })
  assert.deepEqual(parseReelSettings({}).value, {})
})
