import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateContact, normalizeWhatsAppNumber, whatsappChatUrl, whatsappChatUrlForUserAgent, contactMatchesSearch, validateNewClientDates } from '../src/lib/planillasValidation.js';
import { createClient, clientPatch } from '../src/lib/planillasWrite.js';
import { businessDateISO, oneMonthAfterISO } from '../src/lib/planillasRenewal.js';
const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');

test('fijo boliviano con espacios y código de país: guardar, buscar y abrir chat', () => {
  for (const input of ['3 3313031', '33313031', '+591 3 3313031', '00591 3 3313031']) {
    assert.equal(validateContact(input).valid, true);
    assert.equal(normalizeWhatsAppNumber(input), '59133313031');
    assert.equal(whatsappChatUrl(input), 'https://web.whatsapp.com/send?phone=59133313031');
    assert.equal(whatsappChatUrl(input, {mobile:true}), 'https://wa.me/59133313031');
    assert.equal(contactMatchesSearch(input, '3 3313031'), true);
    assert.equal(contactMatchesSearch(input, '+59133313031'), true);
  }
  assert.deepEqual(clientPatch('contact', '3 3313031', {}), {contact:'33313031'});
  assert.equal(contactMatchesSearch('33313031', '---'), false);
  assert.equal(contactMatchesSearch('33313031', '12345'), false);
});

test('WhatsApp directo conserva números internacionales y rechaza inválidos', () => {
  assert.equal(whatsappChatUrl('+56 9 8480 9740'), 'https://web.whatsapp.com/send?phone=56984809740');
  assert.equal(whatsappChatUrl('987654321', {mobile:true}), 'https://wa.me/51987654321');
  assert.equal(whatsappChatUrl('+54 11 15 2345 6789'), 'https://web.whatsapp.com/send?phone=5491123456789');
  assert.equal(whatsappChatUrl('123'), null);
  assert.equal(whatsappChatUrl(''), null);
});

test('fechas de Bolivia y períodos explícitos editables, incluso mismo día', () => {
  assert.equal(businessDateISO(new Date('2026-12-06T02:00:00Z')), '2026-12-05');
  assert.equal(businessDateISO(new Date('2026-12-06T04:00:00Z')), '2026-12-06');
  assert.equal(validateNewClientDates('2026-12-05','2026-12-05').valid, true);
  assert.equal(validateNewClientDates('2026-12-05','2027-01-05').endISO, '2027-01-05');
  for (const [a,b] of [['2026-12-05','2026-12-04'],['2026-02-30','2026-03-05'],['','2026-12-05']]) assert.equal(validateNewClientDates(a,b).valid,false);
});

function mockDB() {
  const rows = [];
  return {rows, db:{from(table) { assert.equal(table,'clients'); return {insert(row) { rows.push(row); return {select() {return {single:async()=>({data:{id:row.id},error:null})};}}; }}; }}};
}

test('alta en las cinco plataformas guarda contacto y fechas juntos, sin tocar otros registros', async () => {
  const {db,rows} = mockDB();
  for (const [sheet,platform] of [['Netflix Privado','Netflix'],['Netflix Compartido','Netflix'],['Prime Video','Prime Video'],['HBO Max','Max'],['ChatGPT Plus','ChatGPT Plus']]) {
    await createClient(db,'u',sheet,{id:'a'},'Prueba','Perfil 1','1234',{contact:'3 3313031',startISO:'2026-12-05',endISO:'2027-01-05'});
    const row=rows.at(-1);
    assert.equal(row.platform,platform); assert.equal(row.contact,'33313031');
    assert.equal(row.start_date,'2026-12-05'); assert.equal(row.end_date,'2027-01-05');
    assert.equal(row.pin,sheet==='Netflix Compartido'?'1234':null);
    assert.equal(row.profile_name,sheet==='ChatGPT Plus'?null:'Perfil 1');
    assert.equal(row.status,'Pendiente'); assert.equal(row.payment_status,'Sin verificar');
  }
  assert.equal(rows.length,5);
});

test('alta con contacto desconocido y fechas por defecto; datos inválidos no escriben', async () => {
  const {db,rows}=mockDB();
  await createClient(db,'u','Netflix Privado',{id:'a'},'Prueba','Perfil 1');
  assert.equal(rows[0].contact,null);
  assert.equal(rows[0].start_date,businessDateISO(new Date(rows[0].created_at)));
  assert.equal(rows[0].end_date,oneMonthAfterISO(rows[0].start_date));
  await assert.rejects(createClient(db,'u','Netflix Privado',{id:'a'},'Prueba','Perfil 1','',{contact:'abc'}),/Usa solo/);
  await assert.rejects(createClient(db,'u','Netflix Privado',{id:'a'},'Prueba','Perfil 1','',{startISO:'2026-12-05',endISO:'2026-12-04'}),/anterior/);
  assert.equal(rows.length,1);
});

test('estructura: campana y búsqueda dentro de una barra sticky, fuera del scroll de pestañas', () => {
  const page=read('src/pages/Planillas.jsx'); const css=read('src/styles.css');
  const bar=page.split('className="planillas-sticky-tools"')[1].split('{(remoteLoading')[0];
  assert.match(bar,/<\/nav>\s*<div className="planillas-notification-slot">/);
  assert.match(bar,/className="filters planillas-search"/);
  assert.match(css,/\.planillas-sticky-tools\s*\{\s*position: sticky;/);
  assert.match(css,/\.planillas-sticky-tools \.planillas-tabs\s*\{\s*position: static/);
  assert.match(css,/animation: playzoneSearchPulse 3s ease-in-out infinite/);
  assert.match(css,/animation: playzoneBlockPulse 3s ease-in-out infinite/);
  assert.match(css,/@media \(prefers-reduced-motion: reduce\)[\s\S]*?animation: none/);
});

test('estructura: formulario común para plazas disponibles y altas libres', () => {
  const page=read('src/pages/Planillas.jsx'); const app=read('src/App.jsx');
  assert.match(page,/openNewClient\(account.id, member.profile\)/);
  assert.match(page,/onClick=\{\(\) => openNewClient\(account.id\)\}/);
  assert.match(page,/startISO: today, endISO: oneMonthAfterISO\(today\)/);
  assert.match(page,/type="tel"/);
  assert.equal((page.match(/type="date" required value=\{newClient\./g)||[]).length,2);
  assert.match(page,/contact: draft.contact, startISO: dates.startISO, endISO: dates.endISO/);
  assert.match(page,/whatsappChatUrlForUserAgent\(contact,/);
  assert.match(app,/whatsappChatUrlForUserAgent\(contact, navigator.userAgent\)/);
});


test('alta: un mes calendario después, incluidos fin de mes y año bisiesto', () => {
  for (const [start, end] of [
    ['2026-12-05', '2027-01-05'], ['2027-01-31', '2027-02-28'],
    ['2028-01-31', '2028-02-29'], ['2027-03-31', '2027-04-30'],
    ['2027-04-30', '2027-05-30'], ['2027-02-28', '2027-03-28'],
  ]) assert.equal(oneMonthAfterISO(start), end);
  for (const invalid of ['', '2027-02-30', '2027-13-01', '31/01/2027']) {
    assert.throws(() => oneMonthAfterISO(invalid), /Fecha de inicio/);
  }
});

test('alta: fecha final explícita editable; si falta, se calcula desde el inicio', async () => {
  const {db,rows} = mockDB();
  await createClient(db,'u','Netflix Privado',{id:'a'},'Prueba','Perfil 1','',{startISO:'2027-01-31'});
  assert.equal(rows[0].end_date,'2027-02-28');
  await createClient(db,'u','Netflix Privado',{id:'a'},'Prueba','Perfil 1','',{startISO:'2027-01-31',endISO:'2027-02-04'});
  assert.equal(rows[1].end_date,'2027-02-04');
});


test('Business en Linux, enlaces normales en Android, iOS, Windows y macOS', () => {
  for (const input of ['3 3313031', '+591 3 3313031']) {
    assert.equal(whatsappChatUrlForUserAgent(input, 'X11; Linux x86_64'), 'playzone-wa-business://chat?phone=59133313031');
    assert.equal(whatsappChatUrlForUserAgent(input, 'Linux; Android 15'), 'https://wa.me/59133313031');
    assert.equal(whatsappChatUrlForUserAgent(input, 'iPhone'), 'https://wa.me/59133313031');
    for (const ua of ['Windows NT', 'Macintosh', '']) assert.equal(whatsappChatUrlForUserAgent(input, ua), 'https://web.whatsapp.com/send?phone=59133313031');
  }
  assert.equal(whatsappChatUrlForUserAgent('+54 11 15 2345 6789', 'Linux'), 'playzone-wa-business://chat?phone=5491123456789');
  assert.equal(whatsappChatUrlForUserAgent('123', 'Linux'), null);
});

test('ambos botones envían el enlace de Business al sistema sin pestaña vacía', () => {
  const page=read('src/pages/Planillas.jsx'), app=read('src/App.jsx');
  assert.match(page,/href=\{chatUrl\}/);
  assert.match(page,/target=\{chatUrl\?\.startsWith\('playzone-wa-business:\/\/'\) \? '_self' : '_blank'\}/);
  assert.match(app,/window\.location\.assign\(url\)/);
});
