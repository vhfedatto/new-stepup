export function getInitials(name: string) {
  return name.trim().split(/\s+/).map(part => part[0]).slice(0, 2).join('').toUpperCase()
}

export default function StudentAvatar({ name }: { name: string }) {
  return <span className="student-avatar" aria-hidden="true">{getInitials(name)}</span>
}
