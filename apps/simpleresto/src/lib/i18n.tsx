'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { MenuLanguage, PublicMenu, PublicMenuProduct } from './public-menu';

/**
 * Idioma de lo que ve el cliente. El texto en español es la clave: fuera del
 * proveedor (o si falta una traducción) se muestra tal cual, así que el panel no cambia.
 */
export type Language = 'es' | MenuLanguage;
export const LANGUAGE_NAME: Record<Language, string> = { es: 'Español', en: 'English', pt: 'Português' };
/** Nombre del idioma para el equipo, que siempre lee en español. */
export const LANGUAGE_LABEL: Record<MenuLanguage, string> = { en: 'Inglés', pt: 'Portugués' };

const DICTIONARY: Record<string, Record<MenuLanguage, string>> = {
    'Pide aquí': { en: 'Order here', pt: 'Peça aqui' },
    '¿Dónde vas a comer?': { en: 'Where will you be eating?', pt: 'Onde você vai comer?' },
    'Comer aquí': { en: 'Eat in', pt: 'Comer aqui' },
    'Para llevar': { en: 'Takeaway', pt: 'Para viagem' },
    'Empezar de nuevo': { en: 'Start over', pt: 'Recomeçar' },
    'Categorías': { en: 'Categories', pt: 'Categorias' },
    'Elige algo para empezar': { en: 'Choose something to start', pt: 'Escolha algo para começar' },
    'Tu nombre, para llamarte (opcional)': { en: 'Your name, so we can call you (optional)', pt: 'Seu nome, para chamarmos você (opcional)' },
    'Hacer el pedido': { en: 'Place order', pt: 'Fazer o pedido' },
    '¿Sigues ahí?': { en: 'Are you still there?', pt: 'Você ainda está aí?' },
    'Tu pedido se borrará en {n} segundos.': { en: 'Your order will be cleared in {n} seconds.', pt: 'Seu pedido será apagado em {n} segundos.' },
    'Seguir pidiendo': { en: 'Keep ordering', pt: 'Continuar pedindo' },
    'Pago recibido': { en: 'Payment received', pt: 'Pagamento recebido' },
    'Escanea para pagar {amount} con Mercado Pago': { en: 'Scan to pay {amount} with Mercado Pago', pt: 'Escaneie para pagar {amount} com Mercado Pago' },
    'Código para pagar': { en: 'Payment code', pt: 'Código para pagar' },
    'Te llamaremos cuando esté listo.': { en: 'We\'ll call you when it\'s ready.', pt: 'Chamaremos você quando estiver pronto.' },
    'Paga {amount} en la caja con este número.': { en: 'Pay {amount} at the counter with this number.', pt: 'Pague {amount} no caixa com este número.' },
    'Un momento…': { en: 'One moment…', pt: 'Um momento…' },
    'Pagar aquí con mi teléfono': { en: 'Pay here with my phone', pt: 'Pagar aqui com meu telefone' },
    'Pagar con tarjeta': { en: 'Pay by card', pt: 'Pagar com cartão' },
    'Paga {amount} en la terminal que está a tu lado.': { en: 'Pay {amount} on the card reader next to you.', pt: 'Pague {amount} na maquininha ao seu lado.' },
    'Pagar en la caja': { en: 'Pay at the counter', pt: 'Pagar no caixa' },
    'Ahora estamos cerrados': { en: 'We\'re closed right now', pt: 'Estamos fechados agora' },
    'Vuelve en nuestro horario de atención.': { en: 'Come back during our opening hours.', pt: 'Volte no nosso horário de atendimento.' },
    'Desde {amount} en productos': { en: 'From {amount} in items', pt: 'A partir de {amount} em itens' },
    'Tengo un cupón': { en: 'I have a coupon', pt: 'Tenho um cupom' },
    'Código del cupón': { en: 'Coupon code', pt: 'Código do cupom' },
    'Revisando…': { en: 'Checking…', pt: 'Verificando…' },
    'Aplicar': { en: 'Apply', pt: 'Aplicar' },
    'Este pedido suma una visita.': { en: 'This order adds one visit.', pt: 'Este pedido soma uma visita.' },
    'Este pedido suma {n} puntos.': { en: 'This order earns {n} points.', pt: 'Este pedido soma {n} pontos.' },
    'Tu pedido suma para tu premio': { en: 'Your order counts towards a reward', pt: 'Seu pedido conta para o seu prêmio' },
    'Con {n} visitas, {reward} de regalo': { en: 'After {n} visits, {reward} off', pt: 'Com {n} visitas, {reward} de presente' },
    'Con {n} puntos, {reward} de regalo': { en: 'With {n} points, {reward} off', pt: 'Com {n} pontos, {reward} de presente' },
    'Se acredita al pagar. Pide tu premio en el local con tu teléfono.': { en: 'Added once you pay. Ask for your reward at the restaurant with your phone number.', pt: 'Creditado ao pagar. Peça seu prêmio no local com seu telefone.' },
    'Quiero sumar': { en: 'Join', pt: 'Quero participar' },
    'Teléfono': { en: 'Phone', pt: 'Telefone' },
    'Acepto que {name} guarde mi nombre y teléfono para sumar mis compras. Puedo pedir que los borren cuando quiera.': { en: 'I agree that {name} keeps my name and phone number to track my purchases. I can ask to have them deleted at any time.', pt: 'Aceito que {name} guarde meu nome e telefone para somar minhas compras. Posso pedir a exclusão quando quiser.' },
    'También quiero recibir sus promociones.': { en: 'I also want to receive their promotions.', pt: 'Também quero receber promoções.' },
    'Correo para las promociones': { en: 'Email for promotions', pt: 'E-mail para as promoções' },
    'Sumarme': { en: 'Join', pt: 'Participar' },
    'Dejar una reseña en Google': { en: 'Leave a review on Google', pt: 'Deixar uma avaliação no Google' },
    'Gracias por tu opinión': { en: 'Thank you for your feedback', pt: 'Obrigado pela sua opinião' },
    '{name} la leerá.': { en: '{name} will read it.', pt: '{name} vai ler.' },
    '¿Cómo estuvo todo?': { en: 'How was everything?', pt: 'Como foi tudo?' },
    'Solo lo ve el local.': { en: 'Only the restaurant sees it.', pt: 'Só o local vê.' },
    'Cuéntanos más': { en: 'Tell us more', pt: 'Conte mais' },
    'Enviar opinión': { en: 'Send feedback', pt: 'Enviar opinião' },
    'Reservar mesa': { en: 'Book a table', pt: 'Reservar mesa' },
    'Elige, envía y te lo llevan a la mesa.': { en: 'Choose, send, and we bring it to your table.', pt: 'Escolha, envie e levamos até a sua mesa.' },
    'Buscar en {n} productos': { en: 'Search {n} items', pt: 'Buscar em {n} itens' },
    'Limpiar búsqueda': { en: 'Clear search', pt: 'Limpar busca' },
    'Buscar': { en: 'Search', pt: 'Buscar' },
    'Ver 1 producto': { en: 'Show 1 item', pt: 'Ver 1 item' },
    '1 producto sin información de alérgenos no aparece. Pregunta al personal.': { en: '1 item without allergen information is hidden. Please ask the staff.', pt: '1 item sem informação de alérgenos não aparece. Pergunte à equipe.' },
    'Horario': { en: 'Opening hours', pt: 'Horário' },
    'Todo el día': { en: 'All day', pt: 'O dia todo' },
    'Abierto': { en: 'Open', pt: 'Aberto' },
    'Abierto hasta las {time}': { en: 'Open until {time}', pt: 'Aberto até {time}' },
    'Cerrado': { en: 'Closed', pt: 'Fechado' },
    'Cerrado, abre hoy a las {time}': { en: 'Closed, opens today at {time}', pt: 'Fechado, abre hoje às {time}' },
    'Cerrado, abre mañana a las {time}': { en: 'Closed, opens tomorrow at {time}', pt: 'Fechado, abre amanhã às {time}' },
    'Cerrado, abre el {day} a las {time}': { en: 'Closed, opens {day} at {time}', pt: 'Fechado, abre {day} às {time}' },
    'Lunes': { en: 'Monday', pt: 'Segunda' },
    'Martes': { en: 'Tuesday', pt: 'Terça' },
    'Miércoles': { en: 'Wednesday', pt: 'Quarta' },
    'Jueves': { en: 'Thursday', pt: 'Quinta' },
    'Viernes': { en: 'Friday', pt: 'Sexta' },
    'Sábado': { en: 'Saturday', pt: 'Sábado' },
    'Domingo': { en: 'Sunday', pt: 'Domingo' },
    'Precios en {currency}, impuestos incluidos.': { en: 'Prices in {currency}, tax included.', pt: 'Preços em {currency}, impostos incluídos.' },
    'Precios en {currency}, sin impuestos.': { en: 'Prices in {currency}, tax not included.', pt: 'Preços em {currency}, sem impostos.' },
    '{n} productos': { en: '{n} items', pt: '{n} itens' },
    '1 producto': { en: '1 item', pt: '1 item' },
    'Sin resultados': { en: 'No results', pt: 'Sem resultados' },
    'Prueba con otra búsqueda o quita los filtros.': { en: 'Try another search or clear the filters.', pt: 'Tente outra busca ou remova os filtros.' },
    'El menú se está preparando': { en: 'The menu is on its way', pt: 'O cardápio está a caminho' },
    'Este local todavía no publica sus productos. Vuelve pronto.': { en: 'Nothing published yet. Please check back soon.', pt: 'Ainda não há itens publicados. Volte em breve.' },
    'Quedan {n}': { en: '{n} left', pt: 'Restam {n}' },
    'Queda 1': { en: '1 left', pt: 'Resta 1' },
    'Antes': { en: 'Was', pt: 'Antes' },
    'Agotado hoy': { en: 'Sold out today', pt: 'Esgotado hoje' },
    'Personalizable': { en: 'Customizable', pt: 'Personalizável' },
    'Incluido': { en: 'Included', pt: 'Incluso' },
    'Elige 1': { en: 'Choose 1', pt: 'Escolha 1' },
    'Elige {n}': { en: 'Choose {n}', pt: 'Escolha {n}' },
    'Elige de {n} a {m}': { en: 'Choose {n} to {m}', pt: 'Escolha de {n} a {m}' },
    'Opcional': { en: 'Optional', pt: 'Opcional' },
    'Opcional · hasta {n}': { en: 'Optional · up to {n}', pt: 'Opcional · até {n}' },
    'opcional': { en: 'optional', pt: 'opcional' },
    'Falta elegir': { en: 'Choose one', pt: 'Falta escolher' },
    'Nota para la cocina': { en: 'Note for the kitchen', pt: 'Observação para a cozinha' },
    'Ej.: sin azúcar, bien caliente': { en: 'E.g. no sugar, extra hot', pt: 'Ex.: sem açúcar, bem quente' },
    'El pedido llegó al máximo': { en: 'Your order is full', pt: 'O pedido atingiu o máximo' },
    'Agregar': { en: 'Add', pt: 'Adicionar' },
    'Pide este producto directamente en el local.': { en: 'Order this item at the counter.', pt: 'Peça este item diretamente no local.' },
    'Filtros': { en: 'Filters', pt: 'Filtros' },
    'Quitar filtros': { en: 'Clear filters', pt: 'Remover filtros' },
    'Ver {n} productos': { en: 'Show {n} items', pt: 'Ver {n} itens' },
    'Prefiero': { en: 'I prefer', pt: 'Prefiro' },
    'Evitar': { en: 'Avoid', pt: 'Evitar' },
    'Si tienes una alergia, avisa siempre al personal: en la cocina puede haber trazas.': { en: 'If you have an allergy, always tell the staff: the kitchen may contain traces.', pt: 'Se você tem alergia, avise sempre a equipe: pode haver traços na cozinha.' },
    '{n} productos sin información de alérgenos no aparecen. Pregunta al personal.': { en: '{n} items without allergen information are hidden. Please ask the staff.', pt: '{n} itens sem informação de alérgenos não aparecem. Pergunte à equipe.' },
    'Contiene: {list}': { en: 'Contains: {list}', pt: 'Contém: {list}' },
    'El local informa que no contiene los alérgenos habituales.': { en: 'The restaurant reports none of the common allergens.', pt: 'O local informa que não contém os alérgenos comuns.' },
    'Alérgenos sin informar: consulta al personal.': { en: 'Allergens not provided: please ask the staff.', pt: 'Alérgenos não informados: consulte a equipe.' },
    'Vegetariano': { en: 'Vegetarian', pt: 'Vegetariano' },
    'Vegano': { en: 'Vegan', pt: 'Vegano' },
    'Picante': { en: 'Spicy', pt: 'Picante' },
    'Gluten': { en: 'Gluten', pt: 'Glúten' },
    'Crustáceos': { en: 'Crustaceans', pt: 'Crustáceos' },
    'Huevo': { en: 'Egg', pt: 'Ovo' },
    'Pescado': { en: 'Fish', pt: 'Peixe' },
    'Maní': { en: 'Peanut', pt: 'Amendoim' },
    'Soya': { en: 'Soy', pt: 'Soja' },
    'Leche': { en: 'Milk', pt: 'Leite' },
    'Frutos secos': { en: 'Tree nuts', pt: 'Castanhas' },
    'Apio': { en: 'Celery', pt: 'Aipo' },
    'Mostaza': { en: 'Mustard', pt: 'Mostarda' },
    'Sésamo': { en: 'Sesame', pt: 'Gergelim' },
    'Sulfitos': { en: 'Sulphites', pt: 'Sulfitos' },
    'Altramuz': { en: 'Lupin', pt: 'Tremoço' },
    'Moluscos': { en: 'Molluscs', pt: 'Moluscos' },
    'Tu pedido #{n} ya está enviado': { en: 'Your order #{n} was sent', pt: 'Seu pedido nº {n} foi enviado' },
    'Ver estado': { en: 'View status', pt: 'Ver status' },
    'Ver mi pedido': { en: 'View my order', pt: 'Ver meu pedido' },
    'Tu pedido': { en: 'Your order', pt: 'Seu pedido' },
    'Va a {table}': { en: 'Going to {table}', pt: 'Vai para {table}' },
    'Ya no está disponible': { en: 'No longer available', pt: 'Não está mais disponível' },
    'Quitar': { en: 'Remove', pt: 'Remover' },
    'Suele pedirse con': { en: 'Often ordered with', pt: 'Costuma ser pedido com' },
    'Tu nombre': { en: 'Your name', pt: 'Seu nome' },
    'Tu teléfono': { en: 'Your phone', pt: 'Seu telefone' },
    'Nota del pedido': { en: 'Order note', pt: 'Observação do pedido' },
    'Ej.: traer todo junto': { en: 'E.g. bring everything together', pt: 'Ex.: trazer tudo junto' },
    'Total estimado': { en: 'Estimated total', pt: 'Total estimado' },
    'Total estimado, sin impuestos': { en: 'Estimated total, before tax', pt: 'Total estimado, sem impostos' },
    'Enviando…': { en: 'Sending…', pt: 'Enviando…' },
    'Enviar pedido': { en: 'Send order', pt: 'Enviar pedido' },
    'Revisa los productos marcados.': { en: 'Check the highlighted items.', pt: 'Revise os itens marcados.' },
    'Pagas después, en el local o desde aquí.': { en: 'You pay later, here or at the counter.', pt: 'Você paga depois, no local ou por aqui.' },
    'Llamar al garzón': { en: 'Call the waiter', pt: 'Chamar o garçom' },
    'Pedir la cuenta': { en: 'Ask for the bill', pt: 'Pedir a conta' },
    'Ya avisamos': { en: 'On our way', pt: 'Já avisamos' },
    'Retirar en el local': { en: 'Pick up', pt: 'Retirar no local' },
    'A domicilio': { en: 'Delivery', pt: 'Entrega' },
    '¿Cómo lo quieres?': { en: 'How would you like it?', pt: 'Como você prefere?' },
    '¿Cuándo lo retiras?': { en: 'When will you pick it up?', pt: 'Quando você vai retirar?' },
    'Lo antes posible': { en: 'As soon as possible', pt: 'O quanto antes' },
    'Listo en unos {n} min': { en: 'Ready in about {n} min', pt: 'Pronto em cerca de {n} min' },
    'Elegir hora': { en: 'Choose a time', pt: 'Escolher horário' },
    'El local está cerrado: elige una hora.': { en: 'We are closed now: choose a time.', pt: 'O local está fechado: escolha um horário.' },
    'Día': { en: 'Day', pt: 'Dia' },
    'Hora': { en: 'Time', pt: 'Hora' },
    'Hoy': { en: 'Today', pt: 'Hoje' },
    'Mañana': { en: 'Tomorrow', pt: 'Amanhã' },
    'El local te avisa ahí si pasa algo con tu pedido.': { en: 'We only use it if something comes up with your order.', pt: 'O local avisa por ali se algo acontecer com o pedido.' },
    'Nota para el local': { en: 'Note for the restaurant', pt: 'Observação para o local' },
    'Continuar': { en: 'Continue', pt: 'Continuar' },
    'Volver': { en: 'Back', pt: 'Voltar' },
    'Confirmar pedido': { en: 'Place order', pt: 'Confirmar pedido' },
    'Podrás pagar en línea o en el local.': { en: 'You can pay online or at the counter.', pt: 'Você pode pagar on-line ou no local.' },
    'Productos': { en: 'Items', pt: 'Itens' },
    'Productos, sin impuestos': { en: 'Items, before tax', pt: 'Itens, sem impostos' },
    'Elegir dirección': { en: 'Choose address', pt: 'Escolher endereço' },
    'Enviado': { en: 'Sent', pt: 'Enviado' },
    'Preparando': { en: 'Preparing', pt: 'Preparando' },
    'Listo': { en: 'Ready', pt: 'Pronto' },
    'Entregado': { en: 'Served', pt: 'Entregue' },
    'Retirado': { en: 'Picked up', pt: 'Retirado' },
    'En camino': { en: 'On its way', pt: 'A caminho' },
    'Pedido enviado': { en: 'Order sent', pt: 'Pedido enviado' },
    'El local ya lo recibió. Te avisamos aquí cuando lo tomen.': { en: 'We have it. This page updates when we start.', pt: 'O local já recebeu. Avisamos aqui quando começarem.' },
    'Lo están preparando': { en: 'We are preparing it', pt: 'Estão preparando' },
    'El local tomó tu pedido.': { en: 'The kitchen is on it.', pt: 'O local aceitou o seu pedido.' },
    'Tu pedido está listo': { en: 'Your order is ready', pt: 'Seu pedido está pronto' },
    'En un momento llega a tu mesa.': { en: 'It will be at your table in a moment.', pt: 'Em instantes chega à sua mesa.' },
    'Ya puedes pasar a retirarlo.': { en: 'You can pick it up now.', pt: 'Você já pode retirar.' },
    'Pedido entregado': { en: 'Order delivered', pt: 'Pedido entregue' },
    'Que lo disfrutes.': { en: 'Enjoy.', pt: 'Bom apetite.' },
    '¡Gracias por tu visita!': { en: 'Thanks for coming!', pt: 'Obrigado pela visita!' },
    'Este pedido ya está cerrado.': { en: 'This order is closed.', pt: 'Este pedido já foi encerrado.' },
    'Pedido anulado': { en: 'Order cancelled', pt: 'Pedido cancelado' },
    'El local anuló este pedido. Si tienes dudas, consulta al personal.': { en: 'The restaurant cancelled this order. Please ask the staff.', pt: 'O local cancelou este pedido. Em caso de dúvida, fale com a equipe.' },
    'Retiras {when}': { en: 'Pick up {when}', pt: 'Retirada {when}' },
    'Pagar la cuenta': { en: 'Pay the bill', pt: 'Pagar a conta' },
    'Pagar ahora': { en: 'Pay now', pt: 'Pagar agora' },
    'Tu cuenta': { en: 'Your bill', pt: 'Sua conta' },
    'La cuenta de {table}': { en: 'Bill for {table}', pt: 'A conta de {table}' },
    'Falta pagar': { en: 'Left to pay', pt: 'Falta pagar' },
    'Paga aquí toda la cuenta o solo tu parte.': { en: 'Pay the whole bill or just your share.', pt: 'Pague a conta toda ou só a sua parte.' },
    'Otra persona está pagando {amount} en este momento.': { en: 'Someone else is paying {amount} right now.', pt: 'Outra pessoa está pagando {amount} agora.' },
    '¿Qué quieres pagar?': { en: 'What would you like to pay?', pt: 'O que você quer pagar?' },
    'Abriendo Mercado Pago…': { en: 'Opening Mercado Pago…', pt: 'Abrindo o Mercado Pago…' },
    'Pagar {amount}': { en: 'Pay {amount}', pt: 'Pagar {amount}' },
    'Pagas en Mercado Pago y vuelves a esta página.': { en: 'You pay on Mercado Pago and come back here.', pt: 'Você paga no Mercado Pago e volta para esta página.' },
    'Cargando la cuenta…': { en: 'Loading the bill…', pt: 'Carregando a conta…' },
    'La cuenta ya está pagada.': { en: 'The bill is paid.', pt: 'A conta já está paga.' },
    'Todo': { en: 'All', pt: 'Tudo' },
    'Personas': { en: 'People', pt: 'Pessoas' },
    'Monto': { en: 'Amount', pt: 'Valor' },
    '¿Qué se cobra ahora?': { en: 'What would you like to pay?', pt: 'O que você quer pagar?' },
    'Entre {n} personas': { en: 'Between {n} people', pt: 'Entre {n} pessoas' },
    'Última parte': { en: 'Last share', pt: 'Última parte' },
    'Se cobra una parte por vez.': { en: 'One share at a time.', pt: 'Uma parte por vez.' },
    'Propina': { en: 'Tip', pt: 'Gorjeta' },
    'Voluntaria': { en: 'Optional', pt: 'Opcional' },
    'Sin propina': { en: 'No tip', pt: 'Sem gorjeta' },
    'Otra': { en: 'Other', pt: 'Outra' },
    'La propina no puede superar lo que se paga.': { en: 'The tip cannot exceed the amount.', pt: 'A gorjeta não pode superar o valor.' },
    'Pagado': { en: 'Paid', pt: 'Pago' },
    'Tu pago quedó registrado.': { en: 'Your payment is registered.', pt: 'Seu pagamento foi registrado.' },
    'Pagas en el local.': { en: 'You pay at the counter.', pt: 'Você paga no local.' },
    'También puedes pagar en el local.': { en: 'You can also pay at the counter.', pt: 'Você também pode pagar no local.' },
    'Este resumen no es una boleta.': { en: 'This summary is not a tax receipt.', pt: 'Este resumo não é um documento fiscal.' },
    'Boleta N.º {n}': { en: 'Tax receipt no. {n}', pt: 'Nota fiscal nº {n}' },
    'Nota de crédito N.º {n}': { en: 'Credit note no. {n}', pt: 'Nota de crédito nº {n}' },
    'Ver': { en: 'View', pt: 'Ver' },
    'Pedir más': { en: 'Order more', pt: 'Pedir mais' },
    'Pedido #{n}': { en: 'Order #{n}', pt: 'Pedido nº {n}' },
    'Descuento': { en: 'Discount', pt: 'Desconto' },
    'Sin conexión. Seguimos intentando actualizar.': { en: 'You are offline. We keep trying.', pt: 'Sem conexão. Continuamos tentando.' },
    'Idioma': { en: 'Language', pt: 'Idioma' },
};

type Vars = Record<string, string | number>;
export type Translate = (text: string, vars?: Vars) => string;

const fill = (text: string, vars?: Vars) => (vars ? text.replace(/\{(\w+)\}/g, (match, key) => String(vars[key] ?? match)) : text);
const spanish: Translate = fill;

type LanguageValue = { language: Language; languages: Language[]; setLanguage: (language: Language) => void; t: Translate };
const Ctx = createContext<LanguageValue>({ language: 'es', languages: ['es'], setLanguage: () => {}, t: spanish });

const STORAGE_KEY = 'simpleresto:idioma';

export function LanguageProvider({ languages, children }: { languages: MenuLanguage[]; children: ReactNode }) {
    const [language, setCurrent] = useState<Language>('es');
    // El HTML del servidor va en español; el idioma del teléfono se aplica al montar.
    useEffect(() => {
        let saved: string | null = null;
        try {
            saved = localStorage.getItem(STORAGE_KEY);
        } catch {
            // Sin almacenamiento: se usa el idioma del navegador.
        }
        const wanted = saved ?? navigator.language.slice(0, 2);
        setCurrent(languages.find((item) => item === wanted) ?? 'es');
    }, [languages]);
    const setLanguage = useCallback((next: Language) => {
        setCurrent(next);
        try {
            localStorage.setItem(STORAGE_KEY, next);
        } catch {
            // Vale solo para esta visita.
        }
    }, []);
    const value = useMemo<LanguageValue>(() => ({
        language,
        languages: ['es', ...languages],
        setLanguage,
        t: language === 'es' ? spanish : (text, vars) => fill(DICTIONARY[text]?.[language] ?? text, vars),
    }), [language, languages, setLanguage]);
    return <Ctx.Provider value={value}><div lang={language} className="contents">{children}</div></Ctx.Provider>;
}

export const useLanguage = () => useContext(Ctx);
export const useT = () => useContext(Ctx).t;

/** Para textos sueltos dentro de una página del servidor. */
export function T({ children, vars }: { children: string; vars?: Vars }) {
    return <>{useT()(children, vars)}</>;
}

function localizeProduct(product: PublicMenuProduct, language: MenuLanguage): PublicMenuProduct {
    const translation = product.translations?.[language];
    if (!translation) return product;
    return {
        ...product,
        name: translation.name || product.name,
        description: translation.description || product.description,
        modifierGroups: product.modifierGroups.map((group) => ({
            ...group,
            name: translation.groups[group.id] || group.name,
            options: group.options.map((option) => ({ ...option, name: translation.options[option.id] || option.name })),
        })),
    };
}

/** La carta en el idioma elegido. Lo que el local no tradujo queda en español. */
export function useLocalizedMenu(menu: PublicMenu): PublicMenu {
    const { language } = useLanguage();
    return useMemo(() => (language === 'es' ? menu : {
        ...menu,
        categories: menu.categories.map((category) => ({
            ...category,
            name: category.translations?.[language] || category.name,
            products: category.products.map((product) => localizeProduct(product, language)),
        })),
    }), [language, menu]);
}

export function LanguagePicker() {
    const { language, languages, setLanguage, t } = useLanguage();
    if (languages.length < 2) return null;
    return (
        <select className="rm-language" value={language} onChange={(event) => setLanguage(event.target.value as Language)} aria-label={t('Idioma')}>
            {languages.map((item) => <option key={item} value={item}>{LANGUAGE_NAME[item]}</option>)}
        </select>
    );
}
