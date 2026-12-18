import type { ReactNode } from "react";

type IconProps = { className?: string };

function Icono({
  className = "size-4",
  children,
}: IconProps & { children: ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      {children}
    </svg>
  );
}

export const IconoMas = ({ className }: IconProps) => (
  <Icono className={className}>
    <path d="M12 4v16m8-8H4" />
  </Icono>
);

export const IconoEntrar = ({ className }: IconProps) => (
  <Icono className={className}>
    <path d="M11 16l-4-4m0 0l4-4m-4 4h14m-5 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h7a3 3 0 013 3v1" />
  </Icono>
);

export const IconoVolver = ({ className }: IconProps) => (
  <Icono className={className}>
    <path d="M9 14 4 9l5-5" />
    <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
  </Icono>
);

export const IconoParticipantes = ({ className }: IconProps) => (
  <Icono className={className}>
    <path d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
  </Icono>
);

export const IconoGrupo = ({ className }: IconProps) => (
  <Icono className={className}>
    <path d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
  </Icono>
);

export const IconoCasa = ({ className }: IconProps) => (
  <Icono className={className}>
    <path d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
  </Icono>
);

export const IconoSala = ({ className }: IconProps) => (
  <Icono className={className}>
    <path d="M5 8h14a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2v-9a2 2 0 012-2z" />
    <path d="M8 8V6a2 2 0 012-2h4a2 2 0 012 2v2M3 13h18" />
  </Icono>
);

export const IconoLlave = ({ className }: IconProps) => (
  <Icono className={className}>
    <path d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
  </Icono>
);

export const IconoCamara = ({ className }: IconProps) => (
  <Icono className={className}>
    <path d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
    <path d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
  </Icono>
);

export const IconoMicrofono = ({ className }: IconProps) => (
  <Icono className={className}>
    <rect x="9" y="2" width="6" height="12" rx="3" />
    <path d="M5 10v2a7 7 0 0014 0v-2m-7 9v3m-4 0h8" />
  </Icono>
);

export const IconoCamaraApagada = ({ className }: IconProps) => (
  <Icono className={className}>
    <path d="m3 3 18 18M10.6 7H14a2 2 0 012 2v1l5-3v10l-3.1-1.9M6 7.5A2 2 0 005 9v8a2 2 0 002 2h9a2 2 0 001.5-.7M9 5h5a2 2 0 012 2v.2" />
  </Icono>
);

export const IconoPantalla = ({ className }: IconProps) => (
  <Icono className={className}>
    <rect x="3" y="4" width="18" height="13" rx="2" />
    <path d="M8 21h8m-4-4v4m-2-9 2-2 2 2m-2-2v4" />
  </Icono>
);

export const IconoChat = ({ className }: IconProps) => (
  <Icono className={className}>
    <path d="M21 11.5a8.4 8.4 0 01-.9 3.8 8.5 8.5 0 01-7.6 4.7 8.4 8.4 0 01-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 01-.9-3.8 8.5 8.5 0 014.7-7.6 8.4 8.4 0 013.8-.9h.5a8.5 8.5 0 018 8z" />
  </Icono>
);

export const IconoCopiar = ({ className }: IconProps) => (
  <Icono className={className}>
    <rect x="8" y="8" width="13" height="13" rx="2" />
    <path d="M16 8V5a2 2 0 00-2-2H5a2 2 0 00-2 2v9a2 2 0 002 2h3" />
  </Icono>
);
