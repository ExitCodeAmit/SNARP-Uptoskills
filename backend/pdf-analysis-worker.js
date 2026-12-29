import { parentPort, workerData } from 'node:worker_threads'
import { analyseExtracted, classifyPdfError, extractPdf } from './pdf-analysis.js'

try {
  parentPort.postMessage({ result: analyseExtracted(await extractPdf(workerData.data)) })
} catch (err) {
  const { code, message } = classifyPdfError(err)
  parentPort.postMessage({ error: message, code })
}
