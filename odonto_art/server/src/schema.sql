-- OdontoArt — esquema MySQL 8+
-- Todas las tablas requeridas por la aplicación

CREATE TABLE IF NOT EXISTS configuracion (
  clave VARCHAR(64) NOT NULL PRIMARY KEY,
  valor LONGTEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS especialistas (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  nombres VARCHAR(120) NOT NULL,
  apellidos VARCHAR(120) NOT NULL,
  especialidad VARCHAR(120) NOT NULL,
  registro_medico VARCHAR(80) NULL,
  documento_identificacion VARCHAR(40) NULL,
  firma_digital LONGTEXT NULL,
  activo TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS especialidades (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(120) NOT NULL,
  codigo VARCHAR(16) NULL,
  activo TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_especialidades_nombre (nombre)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS pacientes (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  tipo_identificacion VARCHAR(8) NOT NULL,
  numero_identificacion VARCHAR(32) NOT NULL,
  fecha_nacimiento DATE NOT NULL,
  nombres VARCHAR(120) NOT NULL,
  apellidos VARCHAR(120) NOT NULL,
  rh VARCHAR(8) NULL,
  foto LONGTEXT NULL,
  ciudad VARCHAR(120) NULL,
  departamento VARCHAR(120) NULL,
  codigo_municipio VARCHAR(12) NULL,
  zona VARCHAR(2) NULL,
  telefono_movil VARCHAR(32) NULL,
  correo VARCHAR(160) NULL,
  ocupacion VARCHAR(120) NULL,
  sexo VARCHAR(1) NULL,
  estado_civil VARCHAR(40) NULL,
  eps_codigo VARCHAR(20) NULL,
  eps_nombre VARCHAR(160) NULL,
  tipo_afiliado VARCHAR(8) NULL,
  numero_autorizacion VARCHAR(64) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_pacientes_identificacion (numero_identificacion),
  CONSTRAINT chk_pacientes_zona CHECK (zona IS NULL OR zona IN ('01','02')),
  CONSTRAINT chk_pacientes_sexo CHECK (sexo IS NULL OR sexo IN ('M','F','I'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS agendas (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  especialista_id INT NOT NULL,
  anio INT NOT NULL,
  mes INT NOT NULL,
  UNIQUE KEY uk_agenda_esp_mes (especialista_id, anio, mes),
  CONSTRAINT fk_agendas_especialista FOREIGN KEY (especialista_id) REFERENCES especialistas(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS agenda_slots (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  agenda_id INT NOT NULL,
  fecha DATE NOT NULL,
  hora CHAR(5) NOT NULL,
  hora_fin CHAR(5) NULL,
  tipo_atencion VARCHAR(32) NOT NULL DEFAULT 'consulta',
  duracion_min INT NOT NULL DEFAULT 30,
  disponible TINYINT(1) NOT NULL DEFAULT 1,
  UNIQUE KEY uk_slot (agenda_id, fecha, hora),
  CONSTRAINT fk_slots_agenda FOREIGN KEY (agenda_id) REFERENCES agendas(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS citas (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  paciente_id INT NOT NULL,
  especialista_id INT NOT NULL,
  slot_id INT NULL,
  fecha DATE NOT NULL,
  hora CHAR(5) NOT NULL,
  motivo VARCHAR(255) NOT NULL,
  tipo_atencion VARCHAR(32) NULL,
  duracion_min INT NULL,
  estado VARCHAR(24) NOT NULL DEFAULT 'programada',
  fecha_recordatorio DATE NULL,
  recordatorio_enviado TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_citas_fecha (fecha),
  KEY idx_citas_especialista (especialista_id),
  CONSTRAINT fk_citas_paciente FOREIGN KEY (paciente_id) REFERENCES pacientes(id),
  CONSTRAINT fk_citas_especialista FOREIGN KEY (especialista_id) REFERENCES especialistas(id),
  CONSTRAINT fk_citas_slot FOREIGN KEY (slot_id) REFERENCES agenda_slots(id),
  CONSTRAINT chk_cita_estado CHECK (estado IN (
    'programada','confirmada','sala_espera','en_consultorio',
    'completada','cancelada','reprogramada','no_asistio'
  ))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS historias_clinicas (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  paciente_id INT NOT NULL,
  cita_id INT NULL,
  especialista_id INT NULL,
  numero_autorizacion VARCHAR(64) NULL,
  fecha DATE NOT NULL,
  motivo_consulta TEXT NULL,
  enfermedad_actual TEXT NULL,
  antecedentes TEXT NULL,
  examen_estomatologico TEXT NULL,
  plan_tratamiento TEXT NULL,
  diagnostico TEXT NULL,
  diagnostico_cie VARCHAR(16) NULL,
  observaciones TEXT NULL,
  anamnesis LONGTEXT NULL,
  tipo_odontograma VARCHAR(16) NOT NULL DEFAULT 'adulto',
  estado VARCHAR(16) NOT NULL DEFAULT 'abierta',
  fecha_cierre DATETIME NULL,
  cerrada_por INT NULL,
  firma_paciente_hc LONGTEXT NULL,
  firma_paciente_token VARCHAR(64) NULL,
  firma_paciente_fecha DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_historias_paciente (paciente_id),
  KEY idx_historias_fecha (fecha),
  CONSTRAINT chk_tipo_odontograma CHECK (tipo_odontograma IN ('adulto','nino','adolescente')),
  CONSTRAINT chk_historia_estado CHECK (estado IN ('abierta','cerrada')),
  CONSTRAINT fk_historias_paciente FOREIGN KEY (paciente_id) REFERENCES pacientes(id),
  CONSTRAINT fk_historias_cita FOREIGN KEY (cita_id) REFERENCES citas(id),
  CONSTRAINT fk_historias_especialista FOREIGN KEY (especialista_id) REFERENCES especialistas(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS odontograma_dientes (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  historia_id INT NOT NULL,
  numero_diente VARCHAR(8) NOT NULL,
  superficie VARCHAR(32) NULL,
  condicion VARCHAR(64) NULL,
  diagnostico TEXT NULL,
  diagnostico_cie VARCHAR(16) NULL,
  tratamiento TEXT NULL,
  observaciones TEXT NULL,
  CONSTRAINT fk_odontograma_historia FOREIGN KEY (historia_id) REFERENCES historias_clinicas(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS periodontograma (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  historia_id INT NOT NULL,
  numero_diente VARCHAR(8) NOT NULL,
  pv_md INT NULL,
  pv_c INT NULL,
  pv_di INT NULL,
  pl_md INT NULL,
  pl_c INT NULL,
  pl_di INT NULL,
  sangrado VARCHAR(32) NULL,
  placa VARCHAR(32) NULL,
  recesion INT NULL,
  movilidad INT NULL,
  furca INT NULL,
  observaciones TEXT NULL,
  UNIQUE KEY uk_periodonto (historia_id, numero_diente),
  CONSTRAINT fk_periodonto_historia FOREIGN KEY (historia_id) REFERENCES historias_clinicas(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS formulas_medicas (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  historia_id INT NOT NULL,
  fecha DATE NOT NULL,
  medicamentos TEXT NOT NULL,
  indicaciones TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_formulas_historia FOREIGN KEY (historia_id) REFERENCES historias_clinicas(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ordenes_laboratorio (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  historia_id INT NOT NULL,
  fecha DATE NOT NULL,
  tipo VARCHAR(16) NOT NULL,
  examenes TEXT NOT NULL,
  indicaciones TEXT NULL,
  diagnostico TEXT NULL,
  diagnostico_cie VARCHAR(16) NULL,
  prioridad VARCHAR(24) NOT NULL DEFAULT 'Rutina',
  lectura LONGTEXT NULL,
  impresion_diagnostica LONGTEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_orden_tipo CHECK (tipo IN ('laboratorio','imagen')),
  CONSTRAINT fk_ordenes_historia FOREIGN KEY (historia_id) REFERENCES historias_clinicas(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS incapacidades (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  historia_id INT NOT NULL,
  fecha_inicio DATE NOT NULL,
  fecha_fin DATE NOT NULL,
  dias INT NOT NULL,
  diagnostico TEXT NULL,
  diagnostico_cie VARCHAR(16) NULL,
  observaciones TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_incap_historia FOREIGN KEY (historia_id) REFERENCES historias_clinicas(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS endodoncias (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  historia_id INT NOT NULL,
  diente VARCHAR(8) NOT NULL,
  diagnostico TEXT NULL,
  plan_tratamiento TEXT NULL,
  preparacion_biomecanica TEXT NULL,
  longitud_trabajo DECIMAL(6,2) NULL,
  instrumental TEXT NULL,
  irrigacion TEXT NULL,
  obturacion TEXT NULL,
  sesiones TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_endo_historia FOREIGN KEY (historia_id) REFERENCES historias_clinicas(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS remisiones (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  historia_id INT NOT NULL,
  fecha DATE NOT NULL,
  especialidad_destino VARCHAR(120) NOT NULL,
  motivo TEXT NOT NULL,
  diagnostico TEXT NULL,
  diagnostico_cie VARCHAR(16) NULL,
  hallazgos TEXT NULL,
  urgencia VARCHAR(24) NOT NULL DEFAULT 'Rutina',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_remisiones_historia FOREIGN KEY (historia_id) REFERENCES historias_clinicas(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS contrareferencias (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  historia_id INT NOT NULL,
  referencia_id INT NULL,
  fecha DATE NOT NULL,
  especialidad_origen VARCHAR(120) NOT NULL,
  resumen_atencion TEXT NOT NULL,
  diagnostico TEXT NULL,
  diagnostico_cie VARCHAR(16) NULL,
  tratamiento_realizado TEXT NULL,
  recomendaciones TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_contra_historia FOREIGN KEY (historia_id) REFERENCES historias_clinicas(id) ON DELETE CASCADE,
  CONSTRAINT fk_contra_referencia FOREIGN KEY (referencia_id) REFERENCES remisiones(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS usuarios (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  usuario VARCHAR(64) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  nombres VARCHAR(120) NOT NULL,
  apellidos VARCHAR(120) NOT NULL,
  rol VARCHAR(24) NOT NULL,
  especialista_id INT NULL,
  activo TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_usuarios_usuario (usuario),
  CONSTRAINT chk_usuarios_rol CHECK (rol IN ('admin','odontologo')),
  CONSTRAINT fk_usuarios_especialista FOREIGN KEY (especialista_id) REFERENCES especialistas(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cups_tarifas (
  codigo VARCHAR(16) NOT NULL PRIMARY KEY,
  nombre VARCHAR(255) NOT NULL,
  tipo VARCHAR(64) NOT NULL,
  valor INT NOT NULL,
  activo TINYINT(1) NOT NULL DEFAULT 1,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cie10 (
  codigo VARCHAR(16) NOT NULL PRIMARY KEY,
  nombre VARCHAR(255) NOT NULL,
  activo TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS medicamentos (
  codigo VARCHAR(32) NOT NULL PRIMARY KEY,
  nombre VARCHAR(255) NOT NULL,
  presentacion VARCHAR(160) NOT NULL,
  posologia_sugerida VARCHAR(255) NULL,
  cantidad_sugerida INT NULL,
  activo TINYINT(1) NOT NULL DEFAULT 1,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS paquetes_servicios (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  codigo VARCHAR(40) NOT NULL,
  nombre VARCHAR(160) NOT NULL,
  descripcion TEXT NULL,
  activo TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_paquetes_codigo (codigo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS paquete_items (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  paquete_id INT NOT NULL,
  cups_codigo VARCHAR(16) NOT NULL,
  cantidad INT NOT NULL DEFAULT 1,
  CONSTRAINT fk_paquete_items_paquete FOREIGN KEY (paquete_id) REFERENCES paquetes_servicios(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sesion_procedimientos (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  historia_id INT NOT NULL,
  cups_codigo VARCHAR(16) NOT NULL,
  descripcion VARCHAR(255) NULL,
  diente VARCHAR(8) NULL,
  cantidad INT NOT NULL DEFAULT 1,
  paquete_id INT NULL,
  valor_unitario INT NULL,
  numero_autorizacion VARCHAR(64) NULL,
  orden INT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_sesion_historia (historia_id),
  CONSTRAINT fk_sesion_historia FOREIGN KEY (historia_id) REFERENCES historias_clinicas(id) ON DELETE CASCADE,
  CONSTRAINT fk_sesion_paquete FOREIGN KEY (paquete_id) REFERENCES paquetes_servicios(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS facturas (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  numero VARCHAR(40) NOT NULL,
  paciente_id INT NOT NULL,
  historia_id INT NULL,
  fecha DATE NOT NULL,
  eps_codigo VARCHAR(20) NULL,
  eps_nombre VARCHAR(160) NULL,
  subtotal INT NOT NULL DEFAULT 0,
  total INT NOT NULL DEFAULT 0,
  estado VARCHAR(24) NOT NULL DEFAULT 'emitida',
  observaciones TEXT NULL,
  creado_por INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_facturas_numero (numero),
  KEY idx_facturas_paciente (paciente_id),
  CONSTRAINT fk_facturas_paciente FOREIGN KEY (paciente_id) REFERENCES pacientes(id),
  CONSTRAINT fk_facturas_historia FOREIGN KEY (historia_id) REFERENCES historias_clinicas(id),
  CONSTRAINT fk_facturas_usuario FOREIGN KEY (creado_por) REFERENCES usuarios(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS factura_items (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  factura_id INT NOT NULL,
  cups_codigo VARCHAR(16) NOT NULL,
  descripcion VARCHAR(255) NOT NULL,
  diente VARCHAR(8) NULL,
  cantidad INT NOT NULL DEFAULT 1,
  valor_unitario INT NOT NULL,
  valor_total INT NOT NULL,
  CONSTRAINT fk_factura_items FOREIGN KEY (factura_id) REFERENCES facturas(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS rips_exportaciones (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  num_factura VARCHAR(40) NULL,
  fecha_generacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  contenido_json LONGTEXT NOT NULL,
  historia_ids VARCHAR(255) NULL,
  estado VARCHAR(16) NOT NULL DEFAULT 'generado'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS consentimientos (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  paciente_id INT NOT NULL,
  especialista_id INT NOT NULL,
  historia_id INT NULL,
  especialidad VARCHAR(120) NULL,
  titulo VARCHAR(255) NOT NULL,
  procedimiento VARCHAR(255) NOT NULL,
  contenido LONGTEXT NOT NULL,
  token VARCHAR(64) NOT NULL,
  estado VARCHAR(16) NOT NULL DEFAULT 'pendiente',
  firma_paciente LONGTEXT NULL,
  firma_especialista_snapshot LONGTEXT NULL,
  fecha_creacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  fecha_firma DATETIME NULL,
  firmado_en_ip VARCHAR(64) NULL,
  creado_por INT NULL,
  pdf_generado TINYINT(1) NOT NULL DEFAULT 0,
  UNIQUE KEY uk_consentimientos_token (token),
  KEY idx_consentimientos_token (token),
  CONSTRAINT chk_consentimiento_estado CHECK (estado IN ('pendiente','firmado','anulado')),
  CONSTRAINT fk_consent_paciente FOREIGN KEY (paciente_id) REFERENCES pacientes(id),
  CONSTRAINT fk_consent_especialista FOREIGN KEY (especialista_id) REFERENCES especialistas(id),
  CONSTRAINT fk_consent_historia FOREIGN KEY (historia_id) REFERENCES historias_clinicas(id),
  CONSTRAINT fk_consent_usuario FOREIGN KEY (creado_por) REFERENCES usuarios(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
