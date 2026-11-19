#!/usr/bin/env node

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const backendDir = path.resolve(scriptDir, '..');
dotenv.config({ path: process.env.ENV_FILE || path.join(backendDir, '.env.demo') });

const databaseName = 'experthub_demo';
const databaseUri = process.env.MONGODB_URI || '';
const seedMode = process.env.DEMO_MODE === 'true';
const credentialsPath = path.join(backendDir, '.demo-credentials.json');

const fail = (message) => {
  console.error(`Demo seed refused: ${message}`);
  process.exit(1);
};

if (process.env.NODE_ENV === 'production') fail('NODE_ENV=production is not permitted.');
if (!seedMode) fail('DEMO_MODE=true is required.');
if (!databaseUri) fail('MONGODB_URI must explicitly point to the dedicated demo database.');
let parsedUri;
try { parsedUri = new URL(databaseUri); } catch { fail('MONGODB_URI is invalid.'); }
if (decodeURIComponent(parsedUri.pathname.replace(/^\//, '')) !== databaseName) {
  fail(`MONGODB_URI database must be exactly ${databaseName}.`);
}
if (process.env.DEMO_SEED_ALLOW_REMOTE !== 'true' && !['127.0.0.1', 'localhost', 'mongo'].includes(parsedUri.hostname)) {
  fail('Remote database seeding requires explicit DEMO_SEED_ALLOW_REMOTE=true.');
}

const { default: mongoose } = await import('mongoose');
const { User, Expert, Service, Booking, Review, Transaction, Conversation, Message } = await import('../src/models/index.js');

const expertsSeed = [
  { first: 'Avery', last: 'Chen', headline: 'Product strategy for early-stage teams', category: 'Product & Design', serviceCategory: 'business-consulting', company: 'Northstar Product Studio', skills: ['Product strategy', 'Roadmapping', 'Discovery'], years: 11, rate: 145, currency: 'USD' },
  { first: 'Jordan', last: 'Patel', headline: 'Finance operations and fundraising readiness', category: 'Finance & Investing', serviceCategory: 'financial-advice', company: 'Cedarline Advisory', skills: ['Financial modeling', 'Fundraising', 'FP&A'], years: 13, rate: 180, currency: 'USD' },
  { first: 'Mina', last: 'Okafor', headline: 'Brand systems that scale with your business', category: 'Marketing & Growth', serviceCategory: 'marketing-strategy', company: 'Brightwell Creative', skills: ['Brand strategy', 'Positioning', 'Messaging'], years: 9, rate: 125, currency: 'GBP' },
  { first: 'Leo', last: 'Martinez', headline: 'Cloud architecture and engineering leadership', category: 'Technology & Engineering', serviceCategory: 'technology-consulting', company: 'Orbitline Systems', skills: ['Cloud architecture', 'Platform engineering', 'Security'], years: 15, rate: 190, currency: 'EUR' },
  { first: 'Nadia', last: 'Brooks', headline: 'Practical leadership coaching for new managers', category: 'Leadership & HR', serviceCategory: 'career-coaching', company: 'Fieldnote Leadership', skills: ['Executive coaching', 'People operations', 'Hiring'], years: 12, rate: 160, currency: 'USD' },
  { first: 'Elliot', last: 'Reed', headline: 'Legal operations and privacy program design', category: 'Legal & Compliance', serviceCategory: 'legal-consultation', company: 'Harbor Compliance Works', skills: ['Privacy programs', 'Contract operations', 'Risk'], years: 14, rate: 210, currency: 'CAD' },
  { first: 'Samira', last: 'Ali', headline: 'Customer research for confident product decisions', category: 'Product & Design', serviceCategory: 'creative-services', company: 'Common Thread Research', skills: ['User research', 'Service design', 'Prototyping'], years: 8, rate: 135, currency: 'USD' },
  { first: 'Theo', last: 'Walker', headline: 'Go-to-market planning for B2B software', category: 'Marketing & Growth', serviceCategory: 'marketing-strategy', company: 'Pinecone Growth Lab', skills: ['Go-to-market', 'Demand generation', 'Analytics'], years: 10, rate: 155, currency: 'AUD' },
  { first: 'Rina', last: 'Sato', headline: 'Reliable data platforms and analytics foundations', category: 'Technology & Engineering', serviceCategory: 'technology-consulting', company: 'Kiteframe Data', skills: ['Data engineering', 'Analytics', 'ML operations'], years: 12, rate: 175, currency: 'EUR' },
  { first: 'Caleb', last: 'Morgan', headline: 'Operations design for growing service businesses', category: 'Business & Strategy', serviceCategory: 'business-consulting', company: 'Good Measure Operations', skills: ['Process design', 'Operations', 'Scaling'], years: 16, rate: 165, currency: 'USD' },
];

const clientsSeed = [
  ['Taylor', 'Wells'], ['Rory', 'Diaz'], ['Emery', 'Singh'], ['Jamie', 'Foster'], ['Sasha', 'Turner'],
  ['Robin', 'Kim'], ['Casey', 'Bennett'], ['Alex', 'Rivera'], ['Morgan', 'Price'], ['Drew', 'Campbell'],
  ['Cameron', 'Bell'], ['Quinn', 'Hayes'], ['Skyler', 'Ward'], ['Reese', 'Perry'], ['Frankie', 'Ross'],
  ['Rowan', 'Gray'], ['Finley', 'James'], ['Blair', 'Cole'], ['Dakota', 'West'], ['Kendall', 'Stone'],
];

const serviceTemplates = [
  { suffix: 'Focus Session', description: 'A focused consultation to clarify the core challenge, compare options, and leave with a practical next-step plan.', duration: 30, multiplier: 0.55 },
  { suffix: 'Working Session', description: 'A collaborative working session to review the context, work through trade-offs, and shape a useful deliverable together.', duration: 60, multiplier: 1 },
  { suffix: 'Deep-Dive Package', description: 'A structured deep dive with preparation, a detailed consultation, and a written follow-up with recommendations and resources.', duration: 90, multiplier: 1.65 },
];

const seedKey = (label) => crypto.createHash('sha256').update(`experthub-portfolio-demo:${label}`).digest('hex').slice(0, 24);
const seedId = (label) => new mongoose.Types.ObjectId(seedKey(label));
const generatedPassword = () => `Demo-${crypto.randomBytes(18).toString('base64url')}A7!`;
const credentials = (() => {
  if (fs.existsSync(credentialsPath)) {
    const saved = JSON.parse(fs.readFileSync(credentialsPath, 'utf8'));
    if (saved?.accounts?.client?.password && saved?.accounts?.expert?.password && saved?.accounts?.admin?.password) return saved;
    fail('The local demo credentials file is malformed. Preserve it and regenerate credentials manually.');
  }
  const created = {
    warning: 'Synthetic local demo accounts only. Never reuse these passwords.',
    accounts: {
      client: { email: 'client@experthub-demo.example.com', password: generatedPassword() },
      expert: { email: 'expert@experthub-demo.example.com', password: generatedPassword() },
      admin: { email: 'admin@experthub-demo.example.com', password: generatedPassword() },
    },
  };
  fs.writeFileSync(credentialsPath, `${JSON.stringify(created, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
  return created;
})();

const getOrCreate = async (Model, id, data) => {
  let document = await Model.findById(id);
  if (document) return document;
  document = new Model({ _id: id, ...data });
  await document.save();
  return document;
};

const upsertUser = async ({ key, email, firstName, lastName, role = 'client', status = 'active', password }) => {
  const id = seedId(`user:${key}`);
  let user = await User.findById(id);
  if (user) return user;
  user = new User({
    _id: id,
    email,
    password: password || generatedPassword(),
    firstName,
    lastName,
    role,
    status,
    emailVerified: true,
    isDemoAccount: true,
    timezone: 'America/New_York',
    language: 'en',
    profilePicture: null,
    notifications: { email: false, sms: false, push: false },
  });
  await user.save();
  return user;
};

const toStartOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const availableDays = () => Array.from({ length: 9 }, (_, index) => {
  const date = toStartOfDay(new Date(Date.now() + (index + 1) * 24 * 60 * 60 * 1000));
  return { date, available: true, slots: [{ start: '09:00', end: '12:00' }, { start: '13:00', end: '17:00' }] };
});

let summary;
try {
  await mongoose.connect(databaseUri, { serverSelectionTimeoutMS: 8000 });
  const actualName = mongoose.connection.name;
  if (actualName !== databaseName) fail(`Connected database name was ${actualName}; refusing all writes.`);
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  if (hello.setName !== 'rs0' || hello.isWritablePrimary !== true) fail('The isolated demo replica set is not the writable rs0 primary.');

  if (process.argv.includes('--reset')) {
    await mongoose.connection.dropDatabase();
    console.log(`Reset completed for the isolated ${databaseName} database.`);
  }

  const users = [];
  for (let index = 0; index < clientsSeed.length; index += 1) {
    const [firstName, lastName] = clientsSeed[index];
    const status = index === 17 ? 'suspended' : index === 18 ? 'deleted' : 'active';
    users.push(await upsertUser({
      key: `client-${index + 1}`,
      email: index === 0 ? credentials.accounts.client.email : `client${String(index + 1).padStart(2, '0')}@experthub-demo.example.com`,
      firstName,
      lastName,
      status,
      password: index === 0 ? credentials.accounts.client.password : undefined,
    }));
  }

  const adminUser = await upsertUser({ key: 'admin', ...credentials.accounts.admin, firstName: 'Demo', lastName: 'Administrator', role: 'admin' });
  const expertProfiles = [];
  for (let index = 0; index < expertsSeed.length; index += 1) {
    const data = expertsSeed[index];
    const isLoginExpert = index === 0;
    const expertUser = await upsertUser({
      key: `expert-${index + 1}`,
      email: isLoginExpert ? credentials.accounts.expert.email : `expert${String(index + 1).padStart(2, '0')}@experthub-demo.example.com`,
      firstName: data.first,
      lastName: data.last,
      role: 'expert',
      password: isLoginExpert ? credentials.accounts.expert.password : undefined,
    });
    const expert = await getOrCreate(Expert, seedId(`expert-profile:${index + 1}`), {
      userId: expertUser._id,
      headline: data.headline,
      bio: `${data.first} helps founders and growing teams make informed decisions in ${data.category.toLowerCase()}. Sessions are practical and collaborative, with clear next steps tailored to the team's goals. This fictional demo biography showcases the professional profile experience.`,
      hourlyRate: data.rate,
      company: data.company,
      experienceYears: data.years,
      skills: data.skills,
      specialties: data.skills.slice(0, 2),
      languages: ['English'],
      category: data.category,
      verificationStatus: 'approved',
      verifiedBadge: true,
      profilePublic: true,
      acceptingBookings: true,
      featured: index < 3,
      featuredUntil: index < 3 ? new Date('2030-01-01T00:00:00.000Z') : undefined,
      availability: {
        timezone: 'America/New_York',
        weeklySchedule: {
          monday: [{ start: '09:00', end: '17:00' }], tuesday: [{ start: '09:00', end: '17:00' }],
          wednesday: [{ start: '09:00', end: '17:00' }], thursday: [{ start: '09:00', end: '17:00' }],
          friday: [{ start: '09:00', end: '16:00' }], saturday: [], sunday: [],
        },
        exceptions: availableDays(),
        bufferMinutes: 15,
        minNoticeHours: 2,
        maxAdvanceDays: 60,
      },
      stats: { totalEarnings: 0, totalSessions: 0, completedSessions: 0, cancelledSessions: 0, rating: 4.6 + (index % 4) / 10, reviewCount: 0, responseTime: 'within a day' },
    });
    if (index < 3 && (!expert.featuredUntil || expert.featured !== true)) {
      expert.featured = true;
      expert.featuredUntil = new Date('2030-01-01T00:00:00.000Z');
      await expert.save();
    }
    expertProfiles.push({ user: expertUser, profile: expert, source: data });
  }

  const services = [];
  for (let expertIndex = 0; expertIndex < expertProfiles.length; expertIndex += 1) {
    const { profile, source } = expertProfiles[expertIndex];
    for (let serviceIndex = 0; serviceIndex < serviceTemplates.length; serviceIndex += 1) {
      const template = serviceTemplates[serviceIndex];
      const amount = Math.round(source.rate * template.multiplier);
      services.push(await getOrCreate(Service, seedId(`service:${expertIndex + 1}:${serviceIndex + 1}`), {
        expertId: profile._id,
        title: `${source.category}: ${template.suffix}`,
        description: `${template.description} This sample service is part of the fictional ExpertHub portfolio demonstration.`,
        shortDescription: `${template.duration}-minute consultation with clear next steps.`,
        duration: template.duration,
        category: source.serviceCategory,
        tags: source.skills.slice(0, 3).map((tag) => tag.toLowerCase().replaceAll(' ', '-')),
        pricing: { type: serviceIndex === 2 ? 'package' : 'fixed', amount, currency: source.currency, packageDetails: serviceIndex === 2 ? { sessionsIncluded: 2, validityDays: 45 } : undefined },
        isActive: true,
        maxBookingsPerDay: 4,
        bufferTime: 15,
        advanceBookingDays: 60,
        cancellationPolicy: 'moderate',
        cancellationHours: 24,
        requirements: { preparationNeeded: 'Bring relevant context and the questions you want to cover.', prerequisites: 'No special preparation is required.' },
        faqs: [{ question: 'What happens after the call?', answer: 'You will leave with practical next steps and resources.' }],
        stats: { totalBookings: 0, completedBookings: 0, cancelledBookings: 0, averageRating: 4.7, totalReviews: 0, totalRevenue: 0 },
        featured: serviceIndex === 0 && expertIndex < 3,
        status: 'approved',
      }));
    }
  }

  const bookingSeeds = [];
  for (let index = 0; index < 32; index += 1) {
    const expertIndex = index % expertProfiles.length;
    const serviceIndex = (index + Math.floor(index / 4)) % serviceTemplates.length;
    const service = services[expertIndex * serviceTemplates.length + serviceIndex];
    const expert = expertProfiles[expertIndex];
    const client = users[(index * 3) % users.length];
    const isPast = index < 18;
    const dayOffset = isPast ? -(3 + ((index * 7) % 70)) : 2 + ((index * 5) % 28);
    const scheduledAt = new Date(Date.now() + dayOffset * 24 * 60 * 60 * 1000);
    scheduledAt.setUTCHours(14 + (index % 4), 0, 0, 0);
    const status = isPast
      ? (index % 4 === 1 ? 'cancelled' : 'completed')
      : (index % 3 === 0 ? 'pending' : index % 3 === 1 ? 'confirmed' : 'payment_pending');
    const baseAmount = service.pricing.amount;
    const pricing = { baseAmount, platformFee: Math.round(baseAmount * 0.15 * 100) / 100, taxAmount: 0, discountAmount: index % 5 === 0 ? 5 : 0, currency: service.pricing.currency };
    const booking = await getOrCreate(Booking, seedId(`booking:${index + 1}`), {
      clientId: client._id,
      expertId: expert.profile._id,
      serviceId: service._id,
      scheduledAt,
      duration: service.duration,
      endTime: new Date(scheduledAt.getTime() + service.duration * 60_000),
      timezone: 'America/New_York',
      status,
      pricing,
      totalAmount: pricing.baseAmount + pricing.platformFee - pricing.discountAmount,
      source: 'admin',
      clientNotes: `DEMO ONLY: preparation notes for a fictional ${expert.source.category} consultation.`,
      cancellation: status === 'cancelled' ? { cancelledBy: client._id, cancelledAt: scheduledAt, reason: 'Fictional sample cancellation', refundEligible: false, refundPercentage: 0 } : undefined,
    });
    bookingSeeds.push({ booking, client, expert, service, status, index });
  }

  const completedBookings = bookingSeeds.filter(({ status }) => status === 'completed');
  for (let index = 0; index < completedBookings.length; index += 1) {
    const { booking, client, expert, service } = completedBookings[index];
    const review = await getOrCreate(Review, seedId(`review:${index + 1}`), {
      reviewerId: client._id,
      expertId: expert.user._id,
      bookingId: booking._id,
      serviceId: service._id,
      rating: 4 + (index % 2),
      detailedRatings: { communication: 5, expertise: 5, professionalism: 4 + (index % 2), valueForMoney: 4, wouldRecommend: true },
      title: ['Clear and thoughtful advice', 'A useful working session', 'Practical recommendations'][index % 3],
      comment: `This fictional sample review describes a focused consultation with helpful context and concrete next steps for the project.`,
      status: 'approved',
      verified: true,
      isPublic: true,
      metadata: { sentiment: 'positive', languageDetected: 'en' },
    });
    if (!booking.reviewId) {
      booking.reviewId = review._id;
      booking.reviewRequestSent = true;
      await booking.save();
    }
  }

  const paymentCandidates = bookingSeeds.filter(({ status }) => status === 'completed').slice(0, 14);
  for (let index = 0; index < paymentCandidates.length; index += 1) {
    const { booking, client, expert } = paymentCandidates[index];
    const amount = Math.round(booking.totalAmount * 100);
    const platformFee = Math.round(amount * 0.15);
    const processingFee = Math.round(amount * 0.029) + 30;
    const status = index < 9 ? 'completed' : index < 12 ? 'pending' : 'failed';
    const completedAt = status === 'completed' ? new Date(booking.scheduledAt.getTime() + 2 * 60 * 60 * 1000) : undefined;
    const initiatedAt = new Date(booking.scheduledAt.getTime() - 7 * 24 * 60 * 60 * 1000);
    await getOrCreate(Transaction, seedId(`transaction:${index + 1}`), {
      fromUserId: client._id,
      toUserId: expert.user._id,
      bookingId: booking._id,
      type: 'booking_payment',
      amount,
      currency: booking.pricing.currency || 'USD',
      fees: { platformFee, paymentProcessingFee: processingFee, tax: 0 },
      netAmount: amount - platformFee - processingFee,
      description: `DEMO ONLY — fictional booking ledger record ${index + 1}; not a Stripe payment.`,
      internalNotes: 'Synthetic portfolio-demo transaction. No Stripe PaymentIntent, charge, transfer, or webhook exists.',
      gateway: { provider: 'manual' },
      status,
      initiatedAt,
      completedAt,
      metadata: { source: 'system', demoRecord: true },
    });
  }

  const conversationSeeds = bookingSeeds.filter(({ index }) => index < 8);
  for (const { booking, client, expert, service, index } of conversationSeeds) {
    const conversation = await getOrCreate(Conversation, seedId(`conversation:${index + 1}`), {
      participants: [
        { userId: client._id, role: 'client', isActive: true },
        { userId: expert.user._id, role: 'expert', isActive: true },
      ],
      type: 'booking',
      bookingId: booking._id,
      title: `${service.title} · Demo conversation`,
      subject: 'Fictional consultation planning',
      status: 'active',
      autoArchiveAfterDays: 30,
      metadata: { messageCount: 0, fileCount: 0, imageCount: 0 },
    });
    for (let messageIndex = 0; messageIndex < 3; messageIndex += 1) {
      const sender = messageIndex % 2 === 0 ? client : expert.user;
      const text = [
        `DEMO ONLY: I would like to focus on the main challenge for our ${service.duration}-minute session.`,
        'That sounds good. Please bring the current plan and the questions you want to prioritize.',
        'Thanks. I have added a short agenda so we can make the best use of our time.',
      ][messageIndex];
      await getOrCreate(Message, seedId(`message:${index + 1}:${messageIndex + 1}`), {
        conversationId: conversation._id,
        senderId: sender._id,
        type: 'text',
        content: text,
        deliveryStatus: 'sent',
        readBy: [{ userId: sender._id, readAt: new Date() }],
        metadata: { platform: 'web' },
      });
    }
    if (!booking.conversationId) {
      booking.conversationId = conversation._id;
      await booking.save();
    }
  }

  const counts = await Promise.all([
    User.countDocuments({ isDemoAccount: true }), Expert.countDocuments(), Service.countDocuments(), Booking.countDocuments(), Review.countDocuments(), Transaction.countDocuments({ 'metadata.demoRecord': true }), Conversation.countDocuments(), Message.countDocuments(),
  ]);
  summary = {
    database: actualName,
    users: counts[0],
    experts: counts[1],
    services: counts[2],
    bookings: counts[3],
    reviews: counts[4],
    fictionalTransactions: counts[5],
    conversations: counts[6],
    messages: counts[7],
    demoAccounts: Object.fromEntries(Object.entries(credentials.accounts).map(([role, account]) => [role, account.email])),
    credentialsFile: credentialsPath,
  };
} catch (error) {
  console.error(`Demo seed failed: ${error.message}\n${error.stack || ''}`);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect().catch(() => {});
}

if (summary) console.log(JSON.stringify(summary, null, 2));
