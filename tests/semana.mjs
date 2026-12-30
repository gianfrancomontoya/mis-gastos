// Una semana inventada en 10 imágenes, como la mandaría cualquiera: billetera y banco, dos capturas que se superponen, una boleta, una que no se lee y otra que dice Hoy y Ayer.
// `dias(n)` da la fecha de hace n días en AAAA-MM-DD. Lo que devuelve es lo que Claude lee de cada imagen.
const f = (dia, hora, nombre, monto, x = {}) => ({ fecha: dia, hora, monto, moneda: 'PEN', sentido: 'sale', que: 'operacion', nombre, persona: false, categoria: null, otra_cuenta: null, cortada: false, ...x });
const C = c => ({ categoria: c });
export function semana(dias) {
  const d = n => dias(n).slice(5), y = filas => ({ clase: 'lista', origen: 'yape', cuenta: null, filas }), b = filas => ({ clase: 'lista', origen: 'interbank', cuenta: null, filas });
  const pasaje = f(d(5), '06:40', 'Pasaje Sur', '3.50', C('Transporte')), super1 = f(d(2), null, 'PLAZA NORTE SUPER', '118.40', C('Comida')), cine = f(d(1), null, 'CINE AZUL', '32.00');
  return [
    y([f(d(6), '07:20', 'Panadería Sol', '5.20', C('Comida')), f(d(6), '12:50', 'Menú El Rincón', '21.00', C('Restaurante')), f(d(6), '19:30', 'Taxi Centro', '12.00', C('Taxi')), pasaje]),
    y([pasaje, f(d(5), '18:20', 'Zoila Paz', '40.00', { sentido: 'entra', persona: true }), f(d(4), '10:00', 'Kiosko Luna', '1.80', C('Comida')), f(d(4), '10:00', 'Kiosko Luna', '1.80', C('Comida'))]),
    b([f(d(5), null, 'BAZAR COLINA', '145.00'), f(d(5), null, 'CAFE LIMON', '27.00'), f(d(3), null, 'GRIFO ESTE', '70.00', C('Transporte'))]),
    { clase: 'boleta', origen: null, cuenta: null, filas: [f(d(4), '18:42', 'Minimarket El Faro', '68.90', C('Comida'))] },
    y([f(d(3), '08:10', 'Pasaje Sur', '3.50', C('Transporte')), f(d(3), '20:40', 'Rosa Vela', '14.00', { persona: true })]),
    b([super1, cine]),
    { clase: 'ilegible', filas: [] },
    y([f('Ayer', '08:15', 'Pasaje Sur', '3.50', C('Transporte')), f('Ayer', '20:15', 'Farmacia Norte', '38.90')]),
    b([super1, cine, f(d(0), null, 'LIBRERIA UNO', '18.00')]),
    y([f(d(0), '09:10', 'Kiosko Luna', '4.00', C('Comida'))])];
}
