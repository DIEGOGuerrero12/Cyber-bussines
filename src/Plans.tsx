import { Brand } from './ui'
import { ArrowRight, Check } from 'lucide-react'

type Plan = { profile: string; name: string; price: string; period?: string; who: string; features: string[]; featured?: boolean }

// Propuesta del modelo de negocio (precios ficticios). En esta versión NO hay límites ni cobro: todas las cuentas tienen todo.
const plans: Plan[] = [
  { profile: 'Ciudadano', name: 'Comunidad', price: 'Gratis', who: 'Personas que quieren participar y ayudar', features: ['Mapa interactivo de Hidalgo', 'Inscripción a jornadas y registro de asistencia con QR', 'Foro y «Reportar una necesidad»', 'Comentarios con fotos en las jornadas', 'Constancias con folio verificable y horas de voluntariado'] },
  { profile: 'Empresa', name: 'Empresa Inicial', price: '$2,000', period: 'MXN al mes', who: 'Empresas que empiezan con su responsabilidad social', features: ['Hasta 3 proyectos activos', '«Ofrecer apoyo» a reportes ciudadanos', 'Sello de organización verificada', 'Perfil público de impacto'] },
  { profile: 'Empresa', name: 'Empresa Impacto', price: '$4,500', period: 'MXN al mes', who: 'Empresas con metas de RSE y reportes', featured: true, features: ['Proyectos y jornadas ilimitados', 'EcoAsistente con IA', 'Reporte de impacto con folio, QR, PDF y CSV', 'Antes y después con fotos', 'Pin destacado con logotipo en el mapa', 'Check-in por QR y asistencia por equipo o sucursal'] },
  { profile: 'Institución', name: 'Institución Aliada', price: '$2,600', period: 'MXN al mes', who: 'Escuelas, universidades y ONG', features: ['Hasta 5 proyectos activos', 'Asistencia por grupo y matrícula, con horas de servicio social', 'Constancias en lote con QR', 'Moderación de sus jornadas', 'Sello de organización verificada'] },
  { profile: 'Institución', name: 'Institución Plus', price: '$8,000', period: 'MXN al mes', who: 'Gobierno e instituciones grandes', features: ['Proyectos ilimitados', 'EcoAsistente con IA', 'Atención de reportes ciudadanos de su zona', 'Indicadores por municipio y organización', 'Reportes de impacto con folio verificable'] },
]

export function PlansPage({ signedIn }: { signedIn: boolean }) {
  return <>
    <header className="public-header"><div className="wrap public-nav"><Brand /><nav aria-label="Navegación pública"><a href="#/necesidades">Necesidades</a><a href="#/eventos">Jornadas</a><a href="#/proyectos">Proyectos</a><a href="#/mapa">Mapa ambiental</a></nav><div className="flex items-center gap-3"><a className="button light" href={signedIn ? '#/resumen' : '#/registro'}>{signedIn ? 'Mi espacio' : 'Crear cuenta'}</a></div></div></header>
    <main className="wrap landing-section plans">
      <div className="text-center"><span className="eyebrow">Planes</span><h1>La ciudadanía ayuda gratis; las organizaciones comprueban su impacto</h1>
        <p className="mx-auto mt-3 max-w-2xl">Así se sostendría Yoltlalli Hidalgo. Quien participa nunca paga; las empresas e instituciones pagan por reportes, verificación y herramientas de gestión.</p></div>
      <p className="notice mx-auto my-6 max-w-3xl"><strong>Versión de demostración.</strong> Los planes son una propuesta de modelo de negocio con precios ilustrativos. Hoy no se cobra nada ni hay límites: cualquier cuenta (ciudadano, empresa o institución) se crea gratis y tiene todos los beneficios.</p>
      <div className="plans-grid">{plans.map(plan => <article key={plan.name} className={'card plan-card ' + (plan.featured ? 'featured' : '')}>
        <span className="badge">{plan.profile}</span><h2>{plan.name}</h2><p className="plan-price"><strong>{plan.price}</strong>{plan.period && <small> {plan.period}</small>}</p><p className="muted">{plan.who}</p>
        <ul className="plan-features">{plan.features.map(feature => <li key={feature}><Check size={16} /><span>{feature}</span></li>)}</ul>
        <a className="button primary" href={signedIn ? '#/resumen' : '#/registro'}>Crear cuenta gratis <ArrowRight size={16} /></a></article>)}</div>
      <section className="card panel mx-auto mt-8 max-w-3xl"><h2>Preguntas frecuentes</h2>
        <dl className="faq"><dt>¿Tengo que pagar para usar la plataforma?</dt><dd>No. En esta versión todas las cuentas son gratuitas y tienen todos los beneficios.</dd>
          <dt>¿Qué cuenta puedo crear?</dt><dd>Ciudadano, Empresa o Institución. El rol de administrador se asigna manualmente por seguridad.</dd>
          <dt>¿Por qué pagarían las organizaciones?</dt><dd>Por reportes de impacto con folio verificable, verificación independiente de sus mediciones y herramientas para gestionar sus jornadas y su personal.</dd>
          <dt>¿Qué no incluye ningún plan?</dt><dd>Estimaciones de CO₂: la plataforma no las calcula porque faltan datos de especie, edad y suelo.</dd></dl></section>
    </main></>
}
