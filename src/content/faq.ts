/**
 * The FAQ as first written. Krishna edits it in the admin (Questions &
 * policies); until her first edit the page shows these, and that edit copies
 * them into the database. Every answer describes what the site actually does.
 * Answers use the markup in lib/rich-text.ts.
 */
export type FaqEntry = { topic: string; question: string; answer: string };

export const FAQ_DEFAULT: FaqEntry[] = [
  {
    topic: "Ordering and paying",
    question: "Do I need an account to order?",
    answer:
      "Yes. [Make an account](/account/sign-up) (or sign in) before you check out: your receipt and every update on your order go to its email. It also keeps all your orders in one place, your addresses and the pieces you save for later.",
  },
  {
    topic: "Ordering and paying",
    question: "How can I pay?",
    answer: "You pay online by UPI, card or netbanking through Razorpay. You'll see the full total, delivery included, before you place the order.",
  },
  {
    topic: "Ordering and paying",
    question: "Is paying online safe?",
    answer:
      "Yes. Payments go through Razorpay's own secure window; your card or UPI details never reach us. Your order is marked paid only once Razorpay confirms the money arrived.",
  },
  {
    topic: "Ordering and paying",
    question: "My money was taken but my order doesn't show as paid.",
    answer: "Please don't pay again. Message us with your order number. If a payment ever reaches us without becoming an order, it's refunded to the way you paid.",
  },
  {
    topic: "Ordering and paying",
    question: "How do discount codes work?",
    answer:
      "Tap “Have a code?” at checkout. One code per order; it comes off the pieces, not delivery. Some codes have dates, a minimum order or can be used once per mobile number, and checkout tells you if one doesn't apply.",
  },
  {
    topic: "Ordering and paying",
    question: "Can I change or cancel my order?",
    answer:
      "Message us as soon as you can, with your order number. Before it's packed, we can usually help with a change or cancel it. Once it's with the courier, it can't be cancelled. See our [cancellation policy](/policies/cancellation).",
  },
  {
    topic: "Delivery",
    question: "Where do you deliver?",
    answer: "Within India, for now. Checkout checks your pincode before you order.",
  },
  {
    topic: "Delivery",
    question: "How much does delivery cost, and how long does it take?",
    answer:
      "Delivery is charged by how far you live from us: less nearby, more further away. Checkout works it out from your pincode and shows it before you pay. Times depend on where you are; see our [shipping policy](/policies/shipping).",
  },
  {
    topic: "Delivery",
    question: "Where's my order?",
    answer:
      "Every order has its own private page, linked from your order email and from your account. It shows each step, and the courier and tracking number once it's sent. Lost the link? [Find your order](/orders).",
  },
  {
    topic: "Delivery",
    question: "Does it come gift-ready?",
    answer: "Every piece is wrapped by hand, with a card bearing its number and name. If it's a gift, tell us in the note at checkout.",
  },
  {
    topic: "Fit, colour and care",
    question: "How do I know it will fit?",
    answer:
      "Every piece lists its garment measurements in centimetres, measured flat. Our [size guide](/size-guide) shows how to compare them with your own, or send us your measurements and we'll suggest a size.",
  },
  {
    topic: "Fit, colour and care",
    question: "Will the colour look like it does on my screen?",
    answer: "Screens show colours a little differently. If you're between two, ask us: we're happy to describe them or send another photo.",
  },
  {
    topic: "Fit, colour and care",
    question: "Will a sold-out colour or size come back?",
    answer: "Often, yes. Choose it on the piece's page and tap “Tell me when it's back”: we'll email you once, the moment it can be bought again.",
  },
  {
    topic: "Fit, colour and care",
    question: "How do I care for my piece?",
    answer: "Each piece's page has its fabric and care instructions, and they're in your shipping email too.",
  },
  {
    topic: "Returns and help",
    question: "Can I return or exchange a piece?",
    answer:
      "See our [returns and exchanges](/policies/returns) page. If something isn't right when it arrives, message us with a photo and we'll help.",
  },
  {
    topic: "Returns and help",
    question: "When will I get my refund?",
    answer: "A refund to a card or UPI usually shows in your account within 5 to 7 working days of us sending it; we email you when we do.",
  },
  {
    topic: "Returns and help",
    question: "How do I reach you?",
    answer: "WhatsApp is quickest, or email. Both are on our [contact page](/contact).",
  },
];
