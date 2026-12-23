// Best effort for display only. Never load credential files to populate this list.
const secrets = [
  ...new Set(
    Object.entries(process.env)
      .filter(([key]) => /(?:TOKEN|SECRET|PASSWORD|PASSWD|API_?KEY|ACCESS_KEY|PRIVATE_KEY)$/i.test(key))
      .map(([, value]) => value ?? '')
      .filter((value) => value.length >= 8),
  ),
].sort((a, b) => b.length - a.length)

export function redact(text: string): string {
  for (const secret of secrets) text = text.replaceAll(secret, '[redacted]')
  return text
    .replace(
      /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
      '[private key redacted]',
    )
    .replace(/\b(?:sk-(?:ant-)?[a-zA-Z0-9_-]{12,}|gh[pousr]_\w{20,}|github_pat_\w{20,})/g, '[redacted]')
    .replace(/(\b(?:Bearer|Basic)\s+)[A-Za-z0-9+_./=~-]{8,}/gi, '$1[redacted]')
    .replace(
      /(\b(?:[\w.-]{0,64}[_-])?(?:(?:api|access|private)[_-]?key|[a-z]{0,24}token|password|passwd|secret|authorization)["']?\s*[:=]\s*["']?)(?:Bearer\s+|Basic\s+)?[^\s"',;}]+/gi,
      '$1[redacted]',
    )
    .replace(/(\b[a-z]{2,20}:\/\/)[^\s/@:]+:[^\s/@]+@/gi, '$1[redacted]@')
}

export function safe(value: string) {
  return redact(value)
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[redacted]')
    .replace(/\b(?:AKIA[A-Z0-9]{16}|AIza[\w-]{30,}|xox[baprs]-[\w-]{12,})/g, '[redacted]')
    .replace(
      /((?:password|secret|token|api[_ -]?key|credential|cookie)\s*["']?\s*(?:is\s+|[:=]\s*)["']?)[^\r\n,;}]+/gi,
      '$1[redacted]',
    )
}
