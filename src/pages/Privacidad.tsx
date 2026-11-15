import { VERSION_AVISO } from '../../supabase/functions/_shared/validacion'

export default function Privacidad() {
  return (
    <article className="contenedor max-w-3xl space-y-4">
      <h1 className="text-2xl">Aviso de privacidad</h1>
      <p className="text-sm text-suave">Versión {VERSION_AVISO} · Documento de prototipo académico, no vigente para operación real.</p>
      <p>
        Carsystem Repuestos S.A.S., NIT <strong>[completar]</strong>, con domicilio en <strong>[completar]</strong> y canal de
        atención <strong>[completar]</strong>, es responsable del tratamiento de los datos que entregas en este formulario,
        conforme a la Ley 1581 de 2012.
      </p>
      <h2 className="text-lg">Qué datos usamos y para qué</h2>
      <p>
        Usamos tu nombre, teléfono, tipo de cliente y vehículo para responder tu solicitud de cotización, confirmar
        compatibilidad y disponibilidad, y hacer seguimiento a tu pedido.
      </p>
      <h2 className="text-lg">Marketing</h2>
      <p>La autorización para recibir promociones es opcional y separada. No afecta tu solicitud.</p>
      <h2 className="text-lg">Tus derechos</h2>
      <p>
        Puedes conocer, actualizar, rectificar y solicitar la supresión de tus datos, revocar la autorización, pedir prueba
        de ella y presentar quejas ante la Superintendencia de Industria y Comercio.
      </p>
    </article>
  )
}
