-- The FAQ as first written, for Krishna to edit in the admin (Questions & policies). Only into an empty table.
INSERT INTO "faq_entries" ("topic", "question", "answer", "position")
SELECT * FROM (VALUES
  ('Ordering and paying', 'Do I need an account to order?', 'Yes. [Make an account](/account/sign-up) (or sign in) before you check out: your receipt and every update on your order go to its email. It also keeps all your orders in one place, your addresses and the pieces you save for later.', 10),
  ('Ordering and paying', 'How can I pay?', 'You pay online by UPI, card or netbanking through Razorpay. You''ll see the full total, delivery included, before you place the order.', 20),
  ('Ordering and paying', 'Is paying online safe?', 'Yes. Payments go through Razorpay''s own secure window; your card or UPI details never reach us. Your order is marked paid only once Razorpay confirms the money arrived.', 30),
  ('Ordering and paying', 'My money was taken but my order doesn''t show as paid.', 'Please don''t pay again. Message us with your order number. If a payment ever reaches us without becoming an order, it''s refunded to the way you paid.', 40),
  ('Ordering and paying', 'How do discount codes work?', 'Tap “Have a code?” at checkout. One code per order; it comes off the pieces, not delivery. Some codes have dates, a minimum order or can be used once per mobile number, and checkout tells you if one doesn''t apply.', 50),
  ('Ordering and paying', 'Can I change or cancel my order?', 'Message us as soon as you can, with your order number. Before it''s packed, we can usually help with a change or cancel it. Once it''s with the courier, it can''t be cancelled. See our [cancellation policy](/policies/cancellation).', 60),
  ('Delivery', 'Where do you deliver?', 'Within India, for now. Checkout checks your pincode before you order.', 70),
  ('Delivery', 'How much does delivery cost, and how long does it take?', 'Delivery is charged by how far you live from us: less nearby, more further away. Checkout works it out from your pincode and shows it before you pay. Times depend on where you are; see our [shipping policy](/policies/shipping).', 80),
  ('Delivery', 'Where''s my order?', 'Every order has its own private page, linked from your order email and from your account. It shows each step, and the courier and tracking number once it''s sent. Lost the link? [Find your order](/orders).', 90),
  ('Delivery', 'Does it come gift-ready?', 'Every piece is wrapped by hand, with a card bearing its number and name. If it''s a gift, tell us in the note at checkout.', 100),
  ('Fit, colour and care', 'How do I know it will fit?', 'Every piece lists its garment measurements in centimetres, measured flat. Our [size guide](/size-guide) shows how to compare them with your own, or send us your measurements and we''ll suggest a size.', 110),
  ('Fit, colour and care', 'Will the colour look like it does on my screen?', 'Screens show colours a little differently. If you''re between two, ask us: we''re happy to describe them or send another photo.', 120),
  ('Fit, colour and care', 'Will a sold-out colour or size come back?', 'Often, yes. Choose it on the piece''s page and tap “Tell me when it''s back”: we''ll email you once, the moment it can be bought again.', 130),
  ('Fit, colour and care', 'How do I care for my piece?', 'Each piece''s page has its fabric and care instructions, and they''re in your shipping email too.', 140),
  ('Returns and help', 'Can I return or exchange a piece?', 'See our [returns and exchanges](/policies/returns) page. If something isn''t right when it arrives, message us with a photo and we''ll help.', 150),
  ('Returns and help', 'When will I get my refund?', 'A refund to a card or UPI usually shows in your account within 5 to 7 working days of us sending it; we email you when we do.', 160),
  ('Returns and help', 'How do I reach you?', 'WhatsApp is quickest, or email. Both are on our [contact page](/contact).', 170)
) AS v("topic", "question", "answer", "position")
WHERE NOT EXISTS (SELECT 1 FROM "faq_entries");
