// Listas fijas del fixture ggm-referencia. Todo inventado: nombres, apellidos y sucursales.
export const NOMBRES = [
  'Abel', 'Agustina', 'Bruno', 'Camila', 'Dante', 'Delfina', 'Emilio', 'Federica', 'Gaspar', 'Helena',
  'Ignacio', 'Julieta', 'Lautaro', 'Marina', 'Nicolás', 'Olivia', 'Pablo', 'Renata', 'Santino', 'Tamara',
  'Ulises', 'Valeria', 'Walter', 'Ximena', 'Yago', 'Zoe',
]

export const APELLIDOS = [
  'Aldamiz', 'Barrenechea', 'Calderani', 'Dorrego Vial', 'Echenique Sol', 'Falconetti', 'Garmendia Roa',
  'Hurtado Lemos', 'Ibarlucea', 'Jaureguiberry', 'Kelmanovich', 'Larrazábal', 'Mondragón Pela', 'Nolasco Reig',
  'Ovejero Tapia', 'Perdriel', 'Quintanar Sosa', 'Rimoldi', 'Sagastume', 'Tolosana', 'Urquijo Ferr',
  'Vallejuelo', 'Wainstein Cruz', 'Yrigoyen Mas', 'Zubiaurre', 'Artigue Pons', 'Bellocq Dias', 'Cuenca Ibáñez',
  'Duhalde Pardo', 'Elizalde Navas', 'Fragapane', 'Gorostiaga', 'Heguilein', 'Iturrioz Vera', 'Lapadula Soto',
  'Marquínez', 'Napolitani Gil', 'Orbegozo', 'Pellegrinelli', 'Ruanova',
]

export const SUCURSALES = [
  { codigo: '01', nombre: 'Casa Central' },
  { codigo: '02', nombre: 'Sucursal Norte' },
  { codigo: '03', nombre: 'Sucursal Sur' },
  { codigo: '04', nombre: 'Sucursal Oeste' },
  { codigo: '05', nombre: 'Sucursal Costa' },
  { codigo: '06', nombre: 'Sucursal Centro' },
  { codigo: '07', nombre: 'Sucursal Valle' },
  { codigo: '08', nombre: 'Depósito Logístico' },
  { codigo: '09', nombre: 'Base de Distribución' },
]

/** Sucursales cuyo personal es del convenio CAMIONEROS; el resto es COMERCIO. */
export const SUCURSALES_CAMIONEROS = ['08', '09']

export const CATEGORIAS = {
  COMERCIO: ['VEND_A', 'VEND_B', 'ADM_A', 'CAJA'],
  CAMIONEROS: ['CHOFER_A', 'CHOFER_B', 'PEON'],
} as const

/** Desconocidos del Excel de entrada: no están en la nómina del estudio. */
export const DESCONOCIDOS = [
  // Existe en la nómina leída de Holistor (S360_NOMINA): hay que darlo de alta en Studio 360.
  { apellidoNombre: 'Pellerano Quiroz, Ismael', legajo: '2901', sucursal: '03', ingreso: '2025-03-10', enNominaLeida: true },
  // Ingreso de este mes: todavía no figura en ninguna liquidación de Holistor, así que falta en S360_NOMINA.
  { apellidoNombre: 'Sarmiento Aguirre, Brenda', legajo: '2902', sucursal: '05', ingreso: '2026-12-01', enNominaLeida: false },
]
