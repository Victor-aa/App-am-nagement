/** Marque d'Atelier Van : un fourgon de profil, posé sur une cote. */
export function Logo() {
  return (
    <svg className="logo" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="var(--sapin)" />
      <path d="M6 20V11.6C6 10.7 6.7 10 7.6 10h10.6c.7 0 1.300.3 1.700.9l2.600 3.500 2.500.8c.6.2 1 .8 1 1.400V20z" fill="var(--sur-sapin)" />
      <path d="M17 12.200h1.300l1.900 2.700H17z" fill="var(--sapin)" />
      <circle cx="11" cy="20.200" r="2.300" fill="var(--sur-sapin)" stroke="var(--sapin)" strokeWidth="1.400" />
      <circle cx="21.500" cy="20.200" r="2.300" fill="var(--sur-sapin)" stroke="var(--sapin)" strokeWidth="1.400" />
      <path d="M6 25.500h20M6 24.400v2.200M26 24.400v2.200" stroke="var(--sur-sapin)" strokeWidth="1.100" strokeLinecap="round" opacity=".75" />
    </svg>
  )
}
