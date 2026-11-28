/**
 * Fecha o menu de ações (<details>) que contém o elemento e devolve o foco ao botão "…".
 * Usado antes de abrir uma confirmação: o menu não fica aberto atrás do modal e,
 * ao fechar o modal, o foco volta a um elemento visível.
 */
export function closeMenuOf(element: Element) {
  const menu = element.closest('details')
  if (!menu) return
  menu.removeAttribute('open')
  menu.querySelector<HTMLElement>('summary')?.focus()
}
