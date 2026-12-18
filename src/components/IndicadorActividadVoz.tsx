type Props = {
  activo: boolean;
  hablando: boolean;
};

export default function IndicadorActividadVoz({ activo, hablando }: Props) {
  if (!activo) return null;

  return (
    <span className={`sala-ondas${hablando ? " sala-ondas--hablando" : ""}`} aria-hidden="true">
      <span />
      <span />
      <span />
    </span>
  );
}
