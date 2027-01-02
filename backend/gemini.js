export async function generateWithGemini(prompt, { imageBuffer = null, mimeType = null } = {}) {
  const apiKey = process.env.GEMINI_API_KEY

  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is missing from backend/.env')
  }

  const parts = [{ text: prompt }]
  if (imageBuffer && mimeType) {
    parts.push({
      inlineData: {
        mimeType,
        data: Buffer.from(imageBuffer).toString('base64'),
      },
    })
  }

  const response = await fetch(
   'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts
          }
        ],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json'
        }
      })
    }
  )

  const data = await response.json()

  if (!response.ok) {
    throw new Error(
      data.error?.message || 'Gemini API request failed'
    )
  }

  const output = data.candidates?.[0]?.content?.parts
    ?.map(part => part.text || '')
    .join('')

  if (!output) {
    throw new Error('Gemini returned an empty response')
  }

  return output
}