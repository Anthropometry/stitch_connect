type ChatLine = {
  role: 'client' | 'tailor'
  text: string
}

const MAX_HISTORY = 12
const MAX_TEXT_LENGTH = 2000

function parseBody(value: unknown) {
  if (!value || typeof value !== 'object') return null
  const body = value as Record<string, unknown>
  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : ''
  const tailor = typeof body.tailor === 'string' ? body.tailor.trim().slice(0, 80) : 'the tailor'
  const rawHistory = Array.isArray(body.history) ? body.history.slice(-MAX_HISTORY) : []
  const history: ChatLine[] = rawHistory.flatMap((line) => {
    if (!line || typeof line !== 'object') return []
    const entry = line as Record<string, unknown>
    if (entry.role !== 'client' && entry.role !== 'tailor') return []
    if (typeof entry.text !== 'string') return []
    const text = entry.text.trim().slice(0, MAX_TEXT_LENGTH)
    return text ? [{ role: entry.role, text }] : []
  })

  if (!prompt || prompt.length > MAX_TEXT_LENGTH) return null
  return { tailor, history }
}

function extractText(response: Record<string, unknown>) {
  if (typeof response.output_text === 'string') return response.output_text.trim()
  if (!Array.isArray(response.output)) return ''

  return response.output
    .flatMap((item) => {
      if (!item || typeof item !== 'object') return []
      const content = (item as { content?: unknown }).content
      return Array.isArray(content) ? content : []
    })
    .flatMap((part) => {
      if (!part || typeof part !== 'object') return []
      const text = (part as { text?: unknown }).text
      return typeof text === 'string' ? [text] : []
    })
    .join('\n')
    .trim()
}

export async function POST(request: Request) {
  const apiKey = process.env.APP_OPENAI_API_KEY
  if (!apiKey) {
    return Response.json({ error: 'AI tailor replies are not configured.' }, { status: 503 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: 'The chat request was not valid JSON.' }, { status: 400 })
  }

  const input = parseBody(body)
  if (!input) {
    return Response.json({ error: 'Enter a message of 2,000 characters or fewer.' }, { status: 400 })
  }

  const conversation = input.history.map((line) => ({
    role: line.role === 'client' ? 'user' : 'assistant',
    content: line.text,
  }))

  try {
    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-4.1-mini',
        instructions: `You are ${input.tailor}, an experienced custom tailor speaking with a client in Stitch Connect. Reply warmly and professionally in 1–3 concise sentences. Give practical fashion, fit, fabric, timing, or order guidance. Ask at most one useful follow-up question. Never claim an order status, price, measurement accuracy, payment, or production commitment that is not present in the conversation. If asked for medical or body-image judgments, stay neutral and focus on garment fit.`,
        input: conversation,
        max_output_tokens: 180,
      }),
      signal: AbortSignal.timeout(30_000),
    })

    const responseText = await response.text()
    if (!response.ok) {
      console.error('AI tailor provider rejected request:', response.status, responseText.slice(0, 120))
      if (response.status === 520 && responseText.includes('Origin is disallowed')) {
        return Response.json(
          { error: 'AI replies are blocked by this team’s internet access policy. Ask an admin to allow api.openai.com, then try again.' },
          { status: 502 },
        )
      }
      return Response.json({ error: 'The AI tailor is temporarily unavailable.' }, { status: 502 })
    }
    const result = JSON.parse(responseText) as Record<string, unknown>

    const reply = extractText(result)
    if (!reply) {
      return Response.json({ error: 'The AI tailor returned an empty response.' }, { status: 502 })
    }

    return Response.json({ reply })
  } catch (error) {
    console.error('AI tailor request failed:', error instanceof Error ? error.message : 'Unknown error')
    return Response.json({ error: 'The AI tailor could not respond. Please try again.' }, { status: 502 })
  }
}
