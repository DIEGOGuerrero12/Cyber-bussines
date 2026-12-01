# Planes de Yoltlalli Hidalgo (documentación del modelo de negocio)

> **Propuesta con precios ilustrativos para el hackathon.** En la aplicación **no hay cobro ni límites**:
> cualquier cuenta (Ciudadano, Empresa o Institución) se crea gratis y tiene **todos** los beneficios.
> El rol de administrador solo se asigna manualmente desde la base de datos.

## Idea central
La ciudadanía participa gratis: es la fuerza que hace posibles las jornadas y valida los resultados.
Las organizaciones pagarían por **comprobar su impacto** (reportes con folio verificable), por la
**verificación independiente** de sus mediciones y por herramientas de gestión.

## Planes por perfil

| Perfil | Plan | Precio (MXN) | Para quién |
|---|---|---|---|
| Ciudadano | **Comunidad** | Gratis | Personas que quieren participar |
| Empresa | **Empresa Inicial** | $2,500 al mes | Empresas que empiezan con su RSE |
| Empresa | **Empresa Impacto** | $4,500 al mes | Empresas con metas de RSE y reportes |
| Institución | **Institución Aliada** | $1,500 al mes | Escuelas, universidades y ONG |
| Institución | **Institución Plus** | $9,500 al mes | Gobierno e instituciones grandes |

Ajustes comerciales (propuesta): pago anual = 10 meses por 12; piloto de 3 meses gratis para las
primeras 10 organizaciones, a cambio de un caso de éxito.

## Qué incluye cada plan y dónde está en la app

### Comunidad (Ciudadano) — gratis
- Mapa de Hidalgo con modos Necesidades · Jornadas · Resultados (`#/mapa`).
- Inscripción a jornadas (con grupo o matrícula opcionales) y **registro de asistencia con QR** (`#/checkin/...`).
- Foro y «Reportar una necesidad» (`#/comunidad`, `#/reportar`).
- Comentarios con fotos en cada jornada.
- Constancias con folio verificable (`#/verificar/<folio>`) y **horas de voluntariado verificadas** en su resumen.

### Empresa Inicial / Empresa Impacto
- «Ofrecer apoyo» a reportes ciudadanos (`#/necesidad/<folio>`).
- Sello «Organización verificada» (lo aprueba un administrador) y **perfil público de impacto** (`#/organizacion/<id>`).
- Proyectos, lotes, jornadas y mediciones (`#/proyectos`).
- **EcoAsistente con IA** en la creación de jornadas.
- **Reporte de impacto con folio**, QR, impresión/PDF y CSV (`#/reporte/<folio>`), con «antes y después».
- **Pin destacado con logotipo** en el mapa para organizaciones verificadas.
- Asistencia por equipo o sucursal (campo «grupo») con exportación a CSV.

### Institución Aliada / Institución Plus
- Todo lo anterior, más:
- **Asistencia por grupo y matrícula**, con horas por persona y exportación a CSV.
- **Constancias en lote con QR** (`#/constancias/<jornada>`).
- Moderación de sus jornadas y de lo ligado a sus proyectos (ocultar con motivo).
- **Zona de atención**: municipios que atiende, con el filtro «Mi zona» en las necesidades.
- **Indicadores por municipio y organización** en el desglose de cada cifra pública.

## Lo que NO existe a propósito
- **Cobro y facturación**: no hay pasarela de pago ni CFDI. Serían la siguiente fase.
- **Límites por plan** («hasta 3 proyectos», «hasta 5 proyectos»): documentados, no aplicados.
- **Estimación de CO₂**: la app dice «sin estimación» porque faltan datos de especie, edad y suelo.
  Para ofrecerla habría que definir una metodología y mostrarla como estimación modelada.

## Ruta propuesta
1. **Demo (hoy):** todas las funciones abiertas, planes como documentación.
2. **Primeros pagos:** pasarela (Mercado Pago o Stripe), límites aplicados en la base de datos, facturación.
3. **Escala:** polígonos dibujados, mapa de calor municipal, patrocinios de comercios para la ciudadanía.

## Cuidados
- Los precios son hipótesis: validarlos con 5 a 10 organizaciones.
- «Verificado» implica un proceso real de revisión con criterios y tiempos claros.
- La verificación debe ser independiente de quien paga.
- Matrículas, nombres en constancias y contactos requieren aviso de privacidad y consentimiento.
