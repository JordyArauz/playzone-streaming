import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateContact, normalizeWhatsAppNumber, whatsappChatUrlForUserAgent } from '../src/lib/planillasValidation.js';
import { createClient, clientPatch } from '../src/lib/planillasWrite.js';
const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');

test('contacto boliviano se guarda sin prefijo y conserva enlace internacional', () => {
  for (const input of ['+591 75351344','59175351344','00591 7535-1344','75351344']) {
    assert.equal(validateContact(input).display, '75351344');
    assert.deepEqual(clientPatch('contact',input,{}), {contact:'75351344'});
    assert.equal(normalizeWhatsAppNumber(input),'59175351344');
    assert.equal(whatsappChatUrlForUserAgent(input,'Linux x86_64'),'playzone-wa-business://chat?phone=59175351344');
  }
  assert.equal(validateContact('+591 3 3313031').display,'33313031');
  assert.equal(validateContact('+56 9 8480 9740').display,'+56984809740');
  assert.equal(validateContact('+591 1234').valid,false);
});

test('alta en las cinco plataformas guarda dispositivo libre y teléfono local', async () => {
  const rows=[];
  const db={from(table) { assert.equal(table,'clients'); return {insert(row) {rows.push(row);return {select(){return {single:async()=>({data:{id:row.id},error:null})}}};}};}};
  for (const [sheet,device] of [['Netflix Privado','TV'],['Netflix Compartido','Celular'],['Prime Video','Computadora'],['HBO Max','  Tablet Samsung  '],['ChatGPT Plus','']]) {
    await createClient(db,'u',sheet,{id:'a'},'Simulado','Perfil 1','',{device,contact:'+591 75351344'});
    assert.equal(rows.at(-1).devices,device.trim()||null);
    assert.equal(rows.at(-1).contact,'75351344');
  }
  assert.deepEqual(clientPatch('device','Otro equipo',{}),{devices:'Otro equipo'});
});

test('formulario ofrece tres opciones de dispositivo y escritura libre',()=>{
  const page=read('src/pages/Planillas.jsx');
  assert.match(page,/\['TV', 'Celular', 'Computadora'\]/);
  assert.match(page,/Dispositivo<input value=\{newClient.device\}/);
  assert.match(page,/device: draft.device/);
  assert.match(page,/onBlur=.*validateContact\(event.target.value\)/);
});

test('menú y búsqueda móviles están integrados en barra sticky, con controles de 44px',()=>{
  const page=read('src/pages/Planillas.jsx'); const css=read('src/styles.css');
  const bar=page.split('className="planillas-sticky-tools"')[1].split('{(remoteLoading')[0];
  assert.match(bar,/className="planillas-mobile-menu" onClick=\{onOpenMenu\}/);
  assert.match(bar,/className="planillas-search-submit" type="submit"/);
  assert.match(css,/\.app-shell:has\(\.app-content--planillas\) > \.mobile-menu-btn \{ display: none; \}/);
  assert.match(css,/\.planillas-mobile-menu, \.planillas-search-submit \{ display: inline-flex;[^}]*min-height: 44px/);
});
