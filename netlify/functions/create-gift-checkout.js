/**
 * Netlify Function: create-gift-checkout
 * Creates a Stripe Checkout Session for gift card purchases
 * LIVE MODE — updated December 2026 (Appendix H: service gift cards + gift cards by amount, server-side price map)
 */

const Stripe = require('stripe');

exports.handler = async function (event) {
    if (event.httpMethod !== 'POST') {
        return { statusCode: 405, body: JSON.stringify({ error: 'Method not allowed' }) };
    }

    let payload;
    try {
        payload = JSON.parse(event.body);
    } catch (err) {
        return { statusCode: 400, body: JSON.stringify({ error: 'Invalid request body' }) };
    }

    const required = ['service_key', 'buyer_name', 'buyer_email', 'recipient_name', 'recipient_email'];
    for (const field of required) {
        if (!payload[field] || !payload[field].toString().trim()) {
            return { statusCode: 400, body: JSON.stringify({ error: `Missing required field: ${field}` }) };
        }
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(payload.buyer_email)) {
        return { statusCode: 400, body: JSON.stringify({ error: 'Invalid buyer email address' }) };
    }
    if (!emailRegex.test(payload.recipient_email)) {
        return { statusCode: 400, body: JSON.stringify({ error: 'Invalid recipient email address' }) };
    }

    // LIVE price IDs, keyed by service. The server picks the price from the
    // service, so a buyer can't pair a cheap price with an expensive service.
    // Any price_id sent by the browser is ignored.
    const PRICE_BY_SERVICE = {
        // Original cards
        golden_package:          'price_1TRbkPALHDTqOlAGljs9T0Yu', // $355
        facial:                  'price_1TRbk4ALHDTqOlAGeCcmuhJW', // $95
        moroccan_bath:           'price_1TRbinALHDTqOlAGH023BiVL', // $145
        smoke_bath_herbal_detox: 'price_1TRbiGALHDTqOlAGUohaBa7O', // $130
        // Appendix H (Dec 2026)
        moroccan_bath_deluxe:              'price_1UkyKZALHDTqOlAGro8m5jLb', // $199
        yoni_smoke_deluxe:                 'price_1UkyKaALHDTqOlAGgeN1f8KS', // $145
        facial_deluxe:                     'price_1UkyKOALHDTqOlAGdQOWGfOi', // $110
        combo_moroccan_yoni:               'price_1UkyKaALHDTqOlAGJqWueQu2', // $275
        combo_moroccan_deluxe_yoni:        'price_1UkyKbALHDTqOlAGSCMBzLEp', // $329
        combo_moroccan_yoni_deluxe:        'price_1UkyKbALHDTqOlAGorlUac4n', // $290
        combo_moroccan_deluxe_yoni_deluxe: 'price_1UkyKcALHDTqOlAG8XY8mG3g', // $344
        // Hair Butter and Steam Only are no longer sold online (Oct 2026).
        // Appendix H Part 2 — gift cards by amount (no expiration, any service).
        // Stripe products "$X Gift Card | Gift Card" created Dec 12, 2026 (approved by Breno).
        amount_100: 'price_1UlyjWALHDTqOlAGt5UeH328', // $100
        amount_150: 'price_1UlyjjALHDTqOlAGGimLbdBy', // $150
        amount_200: 'price_1UlyjkALHDTqOlAGwxdBnG2J', // $200
        amount_250: 'price_1UlyjkALHDTqOlAGswKzRKkJ', // $250
        amount_300: 'price_1UlyjlALHDTqOlAGHdRb6ymh', // $300
        amount_350: 'price_1UlyjlALHDTqOlAG8XCtVZWO', // $350
        amount_400: 'price_1UlyjmALHDTqOlAGogC7ckjR', // $400
    };

    const serviceKey = payload.service_key.toString().trim();
    const priceId = Object.prototype.hasOwnProperty.call(PRICE_BY_SERVICE, serviceKey)
        ? PRICE_BY_SERVICE[serviceKey]
        : null;

    if (!priceId) {
        return { statusCode: 400, body: JSON.stringify({ error: 'Invalid product selection' }) };
    }

    const stripe = Stripe(process.env.STRIPE_SECRET_KEY);
    // Strip trailing slashes so we never build URLs like https://alemspa.com//giftcard/
    const siteUrl = (process.env.SITE_URL || 'https://alemspa.com').replace(/\/+$/, '');

    try {
        const session = await stripe.checkout.sessions.create({
            mode: 'payment',
            line_items: [{ price: priceId, quantity: 1 }],
            customer_email: payload.buyer_email,
            metadata: {
                service_key:     serviceKey,
                buyer_name:      payload.buyer_name.trim(),
                buyer_email:     payload.buyer_email.trim(),
                recipient_name:  payload.recipient_name.trim(),
                recipient_email: payload.recipient_email.trim(),
                gift_message:    (payload.gift_message || '').trim().substring(0, 500),
                delivery_date:   (payload.delivery_date || '').trim()
            },
            success_url: `${siteUrl}/giftcard/success/?session_id={CHECKOUT_SESSION_ID}`,
            cancel_url:  `${siteUrl}/giftcard/cancelled/`,
            payment_intent_data: {
                metadata: {
                    service_key:     serviceKey,
                    buyer_name:      payload.buyer_name.trim(),
                    buyer_email:     payload.buyer_email.trim(),
                    recipient_name:  payload.recipient_name.trim(),
                    recipient_email: payload.recipient_email.trim(),
                    gift_message:    (payload.gift_message || '').trim().substring(0, 500),
                    delivery_date:   (payload.delivery_date || '').trim()
                }
            }
        });

        return {
            statusCode: 200,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: session.url })
        };

    } catch (err) {
        console.error('Stripe session creation error:', err.message);
        return {
            statusCode: 500,
            body: JSON.stringify({ error: 'Payment session could not be created. Please try again.' })
        };
    }
};