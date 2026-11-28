/** Marca visual de campo obrigatório (o campo leva aria-required; o leitor de tela não lê o asterisco). */
export default function RequiredMark() {
  return <span className="required-mark" aria-hidden="true"> *</span>
}

/** Legenda única por formulário. */
export function RequiredNote() {
  return <p className="required-note"><span aria-hidden="true">*</span> Campo obrigatório</p>
}
