import katex from 'katex'
// Local MathML only. No external images, HTML commands or shared macros.
export default function Formula({ tex, source, block }: { tex: string; source: string; block?: boolean }) {
  if (tex.length > 4096) return <code>{source}</code>
  try {
    const math = katex.renderToString(tex, {
      output: 'mathml',
      throwOnError: true,
      trust: false,
      strict: 'error',
      maxSize: 16,
      maxExpand: 250,
      displayMode: block,
    })
    return (
      <span
        className={block ? 'formula block' : 'formula'}
        data-tex={source}
        dangerouslySetInnerHTML={{ __html: math }}
      />
    )
  } catch {
    return <code>{source}</code>
  }
}
