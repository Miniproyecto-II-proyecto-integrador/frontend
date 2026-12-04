export default function IconoSalaUX({ nombre, className = "" }: { nombre: string; className?: string }) {
  return <span aria-hidden="true" className={`sala-icono ${className}`}>{nombre}</span>;
}
