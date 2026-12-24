/**
 * Botón de compra para cualquier sitio:
 *   <script async src="https://…/widget.js" data-evento="mi-evento"></script>
 *   <script async src="https://…/widget.js" data-evento="mi-evento" data-modo="boton" data-texto="Comprar entradas"></script>
 */
const WIDGET = `(function () {
  var script = document.currentScript;
  if (!script) return;
  var slug = script.getAttribute('data-evento');
  if (!slug) return;
  var origin = new URL(script.src).origin;
  var query = new URLSearchParams({ utm_source: location.hostname.replace(/^www\\./, '') });
  if (script.getAttribute('data-ref')) query.set('ref', script.getAttribute('data-ref'));
  if (script.getAttribute('data-codigo')) query.set('code', script.getAttribute('data-codigo'));
  function createFrame(height) {
    var frame = document.createElement('iframe');
    frame.src = origin + '/embed/' + encodeURIComponent(slug) + '?' + query;
    frame.title = 'Comprar entradas';
    frame.style.cssText = 'width:100%;border:0;border-radius:16px;background:#fff;height:' + height;
    window.addEventListener('message', function (event) {
      if (event.origin !== origin || event.source !== frame.contentWindow || !event.data || event.data.type !== 'simpletickets:height') return;
      frame.style.height = Math.min(4000, Math.max(200, Number(event.data.height) || 0)) + 'px';
    });
    return frame;
  }
  if (script.getAttribute('data-modo') !== 'boton') {
    script.parentNode.insertBefore(createFrame('640px'), script);
    return;
  }
  var button = document.createElement('button');
  button.type = 'button';
  button.textContent = script.getAttribute('data-texto') || 'Comprar entradas';
  button.style.cssText = 'font:600 15px system-ui;padding:12px 20px;border:0;border-radius:10px;background:#0E7490;color:#fff;cursor:pointer';
  button.onclick = function () {
    var dialog = document.createElement('dialog');
    dialog.style.cssText = 'width:min(520px,94vw);max-height:92vh;padding:0;border:0;border-radius:18px;overflow:auto';
    var close = document.createElement('button');
    close.type = 'button';
    close.textContent = 'Cerrar';
    close.style.cssText = 'display:block;margin:10px 12px 0 auto;font:600 13px system-ui;border:0;background:none;cursor:pointer';
    close.onclick = function () { dialog.close(); };
    dialog.onclose = function () { dialog.remove(); button.focus(); };
    dialog.append(close, createFrame('80vh'));
    document.body.appendChild(dialog);
    dialog.showModal();
  };
  script.parentNode.insertBefore(button, script);
})();`;

export function GET() {
    return new Response(WIDGET, { headers: { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'public, max-age=3600', 'Access-Control-Allow-Origin': '*' } });
}
