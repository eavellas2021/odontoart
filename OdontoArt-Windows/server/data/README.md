# Catálogos externos (OdontoArt)

Coloque aquí los archivos Excel para mantener los catálogos sin ampliar el código:

| Archivo | Columnas esperadas | Uso |
|---------|-------------------|-----|
| `cups_servicios.xlsx` | COD CUPS, DESCRIPCION | Servicios CUPS de la IPS |
| `medicamentos.xlsx` | CODIGO, NOMBRE, PRESENTACION, POSOLOGIA (opcional) | Medicamentos para fórmulas |

Los **5 medicamentos de la receta IPS** (Amoxicilina, Ibuprofeno, Acetaminofén, Dexametasona, Diclofenaco) vienen precargados en el código y se sincronizan al iniciar el servidor o con **Sincronizar catálogo IPS** en Configuración.

Al iniciar el servidor se sincroniza automáticamente `cups_servicios.xlsx` (si existe).

Desde **Configuración → Catálogos** (admin) puede:
- Reimportar CUPS desde el Excel
- Importar medicamentos desde `medicamentos.xlsx`
- Agregar o editar medicamentos manualmente

Las tarifas (valor) de cada CUPS se conservan en la base de datos aunque actualice las descripciones desde Excel.
