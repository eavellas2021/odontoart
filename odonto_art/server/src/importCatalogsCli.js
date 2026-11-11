import db, { connect } from './db.js';
import { syncCupsFromExcel, seedMedicamentos, syncMedicamentosFromExcel, CUPS_XLSX, DATA_DIR } from './importCatalogs.js';
import path from 'path';

await connect();
const cups = await syncCupsFromExcel(db, { fallback: true });
console.log('CUPS:', cups);
const meds = await seedMedicamentos(db);
console.log('Medicamentos seed:', meds);
const medXlsx = path.join(DATA_DIR, 'medicamentos.xlsx');
try {
  const imported = await syncMedicamentosFromExcel(db, medXlsx);
  console.log('Medicamentos Excel:', imported);
} catch {
  console.log('Sin medicamentos.xlsx (opcional)');
}
console.log('Excel CUPS:', CUPS_XLSX);
process.exit(0);
