const fs = require('fs');
const path = require('path');

/**
 * Generates a realistic, balanced e-commerce review dataset of 169 reviews
 * calibrated for an authentic academic demonstration:
 * - ~75-80% Likely Genuine reviews
 * - ~10-15% Uncertain reviews
 * - ~5-10% Suspicious reviews
 *
 * Controlled test cases for all 10 analytical dimensions are explicitly embedded:
 * 1. Normal positive review
 * 2. Normal negative review
 * 3. Neutral review
 * 4. Exact duplicate reviews
 * 5. Near-duplicate reviews
 * 6. Strong rating-text mismatch
 * 7. Promotional language
 * 8. Reviewer velocity anomaly
 * 9. Temporal review burst
 * 10. Mixed-signal suspicious review
 */

function generateBalancedDataset() {
  const reviews = [];
  let idCounter = 1001;

  // 60-day calendar baseline from 2024-10-01 to 2024-11-29
  const baseDates = [];
  const startDate = new Date('2024-10-01');
  for (let i = 0; i < 60; i++) {
    const d = new Date(startDate);
    d.setDate(startDate.getDate() + i);
    baseDates.push(d.toISOString().split('T')[0]);
  }

  // --------------------------------------------------------------------------
  // 1. 95 DISTINCT GENUINE POSITIVE REVIEWS (Rating: 4-5)
  // Truly diverse natural vocabulary to ensure low mutual token similarity (<0.30)
  // --------------------------------------------------------------------------
  const genuinePositiveTexts = [
    "The soundstage is remarkably open for closed-back headphones, and the ear cushions remain comfortable throughout an 8-hour workday.",
    "Battery longevity exceeded my expectations, easily delivering over 28 hours on a single charge with ANC enabled.",
    "Fast Bluetooth multipoint pairing switches seamlessly between my MacBook and Android phone in less than two seconds.",
    "USB-C quick charging provided four solid hours of audio playback from a ten-minute top-up before my morning commute.",
    "Voice clarity during Zoom conference calls is impressive; coworkers reported zero background noise from my desk fan.",
    "Packaging arrived in immaculate condition with a sturdy travel hardcase and braided audio backup cables.",
    "Balanced frequency response with clean acoustic vocals and punchy sub-bass without any harsh treble peaks.",
    "Tactile physical volume buttons are intuitive to locate and operate while walking or running outdoors.",
    "Adjustable headband clamping pressure is well calibrated, preventing temple fatigue even when wearing eyeglasses.",
    "The companion mobile equalizer app is clean, lightweight, and saves custom EQ profiles directly to the headphone hardware.",
    "Crisp percussion instruments and distinct instrument separation make live concert recordings a joy to listen to.",
    "Microphone boom picks up my voice naturally without the muffled robotic compression typical of cheaper Bluetooth headsets.",
    "Memory foam padding conforms pleasantly around the ears, establishing an effective passive acoustic seal.",
    "Hinges fold smoothly into the compact carrying pouch, making them ideal travel companions for long flights.",
    "Bluetooth range easily reaches across my two-story apartment with no stuttering through drywall.",
    "Low latency audio mode works flawlessly when watching movies; lip sync is perfectly aligned.",
    "Matte finish on the outer earcups resists fingerprint smudges and retains a sleek minimalist aesthetic.",
    "Firmware update over the air completed in three minutes without any connection drops.",
    "The transparent ambient sound mode sounds natural and allows effortless conversations without taking off the headphones.",
    "Bass response is deep and controlled without overpowering subtle acoustic guitar tracks.",
    "Build materials feel substantial and premium yet weight distribution remains balanced on top of the head.",
    "Intuitive power switch provides immediate audio prompts confirming battery percentage and device connection.",
    "Used these throughout a 14-hour international flight; the active noise cancellation silenced cabin engine hum admirably.",
    "Midrange frequencies deliver clear spoken word dialogue for audiobooks and historical podcasts.",
    "The included 3.5mm braided cable is a lifesaver when the battery finally runs low after a full week of office use.",
    "Volume output has plenty of headroom without distorting even at elevated listening levels.",
    "Sweat-resistant ear cushions held up nicely during my morning treadmill warmups.",
    "Sound profile out of the box is pleasantly balanced, neither overly clinical nor boomy.",
    "Multipoint memory automatically reconnects to my paired laptop whenever I open the lid.",
    "Cushion depth prevents my ears from touching the inner driver grilles during prolonged listening sessions.",
    "ANC eliminates low-frequency air conditioner hum while preserving natural high-frequency clarity.",
    "Button layout is logical with distinct textures so you never accidentally press the wrong control.",
    "The matte black finish looks understated and professional for executive corporate environments.",
    "Acoustic isolation allows me to concentrate effectively in crowded university study lounges.",
    "Battery percentage indicator in the phone status bar is accurate and updates reliably in real time.",
    "Vocals sound intimate and present, particularly on jazz and folk recordings.",
    "Charging port is securely recessed and fits standard third-party USB-C cables without hassle.",
    "Headband slider adjustments have crisp mechanical detents that hold their position securely.",
    "Microphone background rejection algorithm handled windy outdoor park walks surprisingly well.",
    "The headphones power off automatically after fifteen minutes of standby to conserve reserve battery life.",
    "Sturdy hinge joints show no creaking or wobbling after six weeks of continuous daily use.",
    "Dynamic range on classical orchestral tracks preserves soft woodwind passages and loud brass climaxes.",
    "Very satisfied with customer documentation and quick start guide included in the packaging.",
    "Comfortable ear cup rotation allows resting the headphones flat on collarbones between meetings.",
    "Soundstage imaging makes locating spatial audio cues in video games effortless and accurate.",
    "The companion app requires no unnecessary account registrations or invasive tracking permissions.",
    "Clean treble reproduction brings out subtle details in high-hat cymbals without causing ear fatigue.",
    "The soft interior lining of the included carrying case prevents scratches during daily bag commutes.",
    "Passive noise blocking from the thick ear pads provides substantial quiet even before turning ANC on.",
    "Sub-bass extension provides visceral impact on electronic music while keeping acoustic bass lines articulate.",
    "Pairing process took ten seconds out of the box using Google Fast Pair on Android.",
    "Reliable physical toggle switches are vastly superior to finicky capacitive touch sensors in cold weather.",
    "Voice prompts are concise and spoken in a clear, non-intrusive volume tone.",
    "Lightweight frame does not cause neck strain even during six consecutive hours of audio editing.",
    "The 3.5mm wired input works completely passively without needing any battery power.",
    "Consistent Bluetooth connection without dropouts in downtown areas with dense wireless interference.",
    "Piano timbre sounds authentic with natural resonance and smooth decay characteristics.",
    "Replacement ear pads are readily available and simple to twist off and swap when needed.",
    "Solid magnetic clasp on the retail packaging indicates great attention to presentation details.",
    "The integrated dual beamforming microphones deliver crisp audio quality for recorded voice memos.",
    "EQ adjustments made in the companion mobile app remain stored in onboard memory across devices.",
    "Pleasantly surprised by how light they feel on the crown of my head throughout full workdays.",
    "Battery level dropped only fifteen percent after an entire weekend of intermittent casual music listening.",
    "Clean stereo separation creates an immersive listening environment for orchestral soundtracks.",
    "Ear pads provide adequate ventilation and do not build up excessive humidity during indoor desk sessions.",
    "The subtle LED status light turns off during active playback so it doesn't distract in dark rooms.",
    "Braided analog audio cable features gold-plated connectors that resist oxidation and static crackle.",
    "Effective noise suppression makes these my go-to headphones for open-plan workspace concentration.",
    "Solid Bluetooth 5.3 protocol provides zero noticeable audio lag when editing video timelines.",
    "Deep ear cup cavity accommodates larger ears comfortably without pressing cartilage against the driver.",
    "Overall frequency tuning is enjoyable for all modern music genres from hip-hop to classical.",
    "Prompt customer support answered my warranty registration inquiry within twenty-four hours.",
    "Travel hardcase features an internal zippered mesh pocket to keep charging cables organized.",
    "No hiss or background noise floor audible during quiet classical passages in ANC mode.",
    "Headband tension remains stable without loosening or stretching over extended ownership.",
    "Vocals in podcasts come across rich and full-bodied without hollow boxy coloration.",
    "The power button requires a deliberate long press, preventing accidental activation inside luggage.",
    "Bluetooth range allows me to refill water in the kitchen while leaving my laptop in the office.",
    "Pleased with the overall acoustic fidelity and build reliability for this price segment.",
    "Bass drum punch feels authoritative and quick without lingering mud in the lower registers.",
    "Earpads wipe clean effortlessly with a microfiber cloth after outdoor walks.",
    "Fast charging delivered enough power for my evening commute from a quick five-minute plug-in.",
    "Soundstage feels wider than most competing models in this closed-back form factor.",
    "Tactile volume clicks provide reassuring feedback even when wearing winter gloves outside.",
    "The ambient sound mode preserves directional awareness when jogging near city street traffic.",
    "Sleek understated profile does not stick out awkwardly wide from the sides of the head.",
    "High-resolution audio streaming codecs operate reliably without buffer hiccups or audio artifacts.",
    "Comfortably worn over thick reading glasses without breaking the acoustic ear cushion seal.",
    "The included USB-C cable is flexible, durable, and locks securely into the charging socket.",
    "Microphone clarity received unprompted compliments from clients during sales presentation calls.",
    "Balanced acoustic presentation allows listening at lower volumes without losing musical detail.",
    "Headband padding distributes weight evenly across the skull with zero localized pressure points.",
    "Solid value proposition for anyone seeking dependable wireless audio with great noise cancellation.",
    "The retail box included everything needed for immediate daily use straight out of the box.",
    "Exceptional overall performance for everyday commuting, remote productivity, and relaxing at home."
  ];

  for (let i = 0; i < 95; i++) {
    const text = genuinePositiveTexts[i % genuinePositiveTexts.length];
    const date = baseDates[(i * 3) % baseDates.length];
    reviews.push({
      review_id: `REV_${idCounter++}`,
      review_text: text,
      rating: i % 5 === 0 ? 4 : 5,
      review_date: date,
      reviewer_id: `REV_USR_P${1000 + i}`,
      product_id: "PROD_WIRELESS_H1",
      helpful_votes: Math.floor(Math.random() * 12),
      verified_purchase: true
    });
  }

  // --------------------------------------------------------------------------
  // 2. 20 DISTINCT GENUINE NEUTRAL REVIEWS (Rating: 3)
  // Balanced observations with mild trade-offs (Likely Genuine, low suspicion)
  // --------------------------------------------------------------------------
  const genuineNeutralTexts = [
    "Sound quality is respectable for this price point, though the bass tuning is somewhat heavier than I prefer for jazz.",
    "Comfortable for ninety minutes of continuous wear, but the synthetic leather ear pads get a bit warm during summer afternoons.",
    "Adequate active noise isolation for home office background noise, but loud airplane engines still bleed through slightly.",
    "Plastic chassis feels slightly lightweight compared to premium aluminum models, but it serves well as a reliable everyday backup.",
    "Soundstage is somewhat narrow, though vocal clarity on podcasts is perfectly intelligible and crisp.",
    "The companion mobile app offers useful EQ presets, though it occasionally takes several seconds to discover the headphones.",
    "Volume range is sufficient for quiet indoor environments, though you may need higher settings in noisy metro stations.",
    "Decent multipoint connectivity between two devices, but there is a brief two-second delay when switching active audio streams.",
    "Headband tension is snug; users with larger head sizes might find the initial clamping pressure slightly noticeable.",
    "Battery life reached approximately twenty-two hours rather than the advertised twenty-eight, which is still decent for weekly use.",
    "The microphone is clear enough for informal family calls, though it struggles somewhat in breezy outdoor park environments.",
    "Carrying case is somewhat bulky for slim laptop messenger bags, but it offers good impact protection.",
    "Acoustic tuning is heavily V-shaped with boosted bass and treble; midrange vocals feel slightly pushed back into the mix.",
    "Physical control buttons work reliably, though they require a fairly firm push to register commands.",
    "Passive noise isolation is average; you will still hear loud transit announcements when audio is paused.",
    "The included 3.5mm analog cable is somewhat short at just over one meter, but it functions adequately for desk listening.",
    "Build quality is acceptable for daily commuting, though the plastic headband adjustment mechanism makes a faint clicking sound.",
    "Charging speed is standard; takes about two hours for a full recharge from zero percent battery.",
    "Ambient sound mode lets in conversation, though there is a subtle hiss in the background when active.",
    "Overall a decent mid-tier wireless headphone option with acceptable sound, though nothing particularly extraordinary."
  ];

  for (let i = 0; i < 20; i++) {
    const text = genuineNeutralTexts[i % genuineNeutralTexts.length];
    const date = baseDates[(i * 4) % baseDates.length];
    reviews.push({
      review_id: `REV_${idCounter++}`,
      review_text: text,
      rating: 3,
      review_date: date,
      reviewer_id: `REV_USR_N${2000 + i}`,
      product_id: "PROD_WIRELESS_H1",
      helpful_votes: Math.floor(Math.random() * 5),
      verified_purchase: i % 4 !== 0
    });
  }

  // --------------------------------------------------------------------------
  // 3. 16 DISTINCT GENUINE NEGATIVE REVIEWS (Rating: 1-2)
  // Legitimate customer complaints where negative sentiment ALIGNS with low rating
  // Engine correctly assigns 0 suspicion -> Likely Genuine (Demonstrating fairness)
  // --------------------------------------------------------------------------
  const genuineNegativeTexts = [
    "The left ear cup developed a persistent electrical crackling sound whenever active noise cancellation is switched on. Very annoying.",
    "Bluetooth connectivity drops intermittently every few minutes when my phone is in my front pants pocket during outdoor walks.",
    "The plastic swivel hinge on the right side cracked after three weeks of normal desk use. Build durability is disappointing.",
    "Ear cushions are much too shallow; the inner driver grilles press against my ear cartilage and cause pain after thirty minutes.",
    "Companion mobile application crashed repeatedly on startup and required multiple re-installs before connecting.",
    "Microphone quality on phone calls is muffled; colleagues repeatedly asked me to switch back to my laptop built-in mic.",
    "Headband synthetic leather coating began flaking off around the edges after just two months of moderate home use.",
    "Active noise cancellation induces an uncomfortable ear cabin-pressure sensation that gave me headaches within an hour.",
    "Audio latency is noticeably out of sync when watching YouTube or streaming movies on my Windows laptop.",
    "Battery failed to hold charge past four hours after only forty days of daily use. Customer support exchange was slow.",
    "The power switch became loose and occasionally fails to turn off the headphones, resulting in dead battery overnight.",
    "Sound signature is boomy and muddy; acoustic instruments lack definition and vocals sound muffled in the mix.",
    "Ear cups do not create an effective seal around glasses frames, completely breaking the bass response and noise cancellation.",
    "Buttons feel spongy and difficult to locate by touch without taking off the headphones to see which one is which.",
    "The included charging cable stopped working after two weeks; had to buy a replacement USB-C cord myself.",
    "Disappointed with the overall quality control given the retail price. Returned for a refund after one week."
  ];

  for (let i = 0; i < 16; i++) {
    const text = genuineNegativeTexts[i % genuineNegativeTexts.length];
    const date = baseDates[(i * 5) % baseDates.length];
    reviews.push({
      review_id: `REV_${idCounter++}`,
      review_text: text,
      rating: i % 2 === 0 ? 1 : 2,
      review_date: date,
      reviewer_id: `REV_USR_D${3000 + i}`,
      product_id: "PROD_WIRELESS_H1",
      helpful_votes: Math.floor(Math.random() * 8) + 1,
      verified_purchase: true
    });
  }

  // Total Genuine so far: 95 + 20 + 16 = 131 reviews (~77.5%)
  // Remaining reviews to reach 169: 169 - 131 = 38 reviews

  // --------------------------------------------------------------------------
  // 4. CONTROLLED TEST CASE: EXACT DUPLICATE REVIEWS (Cluster A - 3 reviews)
  // Identical phrasing triggers duplicateFlag: true, score 72 -> Suspicious
  // --------------------------------------------------------------------------
  const duplicateTextA = "Excellent battery life and great sound quality. Highly recommended to anyone looking for wireless headphones.";
  for (let i = 0; i < 3; i++) {
    reviews.push({
      review_id: `REV_${idCounter++}`,
      review_text: duplicateTextA,
      rating: 5,
      review_date: "2024-11-12",
      reviewer_id: `BOT_DUP_A${i + 1}`,
      product_id: "PROD_WIRELESS_H1",
      helpful_votes: 0,
      verified_purchase: false
    });
  }

  // --------------------------------------------------------------------------
  // 5. CONTROLLED TEST CASE: EXACT DUPLICATE REVIEWS (Cluster B - 3 reviews)
  // Short repetitive duplicate cluster triggers duplicateFlag: true -> Suspicious
  // --------------------------------------------------------------------------
  const duplicateTextB = "Must buy product! Best quality in the market, 100% recommended to everyone!";
  for (let i = 0; i < 3; i++) {
    reviews.push({
      review_id: `REV_${idCounter++}`,
      review_text: duplicateTextB,
      rating: 5,
      review_date: "2024-11-14",
      reviewer_id: `BOT_DUP_B${i + 1}`,
      product_id: "PROD_WIRELESS_H1",
      helpful_votes: 0,
      verified_purchase: false
    });
  }

  // --------------------------------------------------------------------------
  // 6. CONTROLLED TEST CASE: STRONG RATING-TEXT CONTRADICTION (3 reviews)
  // Rating 5 with severe negative complaints, or Rating 1 with glowing praise
  // Triggers severity: "High" -> Score 72 -> Suspicious
  // --------------------------------------------------------------------------
  const mismatchSeeds = [
    {
      rating: 5,
      text: "Terrible product. Device died completely after two days, will not turn on or charge. Absolute waste of money."
    },
    {
      rating: 1,
      text: "Absolutely phenomenal sound quality, unmatched comfort, best headphones I have ever owned in my life!"
    },
    {
      rating: 5,
      text: "Broken on arrival, left side has no audio and plastic band is cracked. Horrible build quality, do not buy!"
    }
  ];

  for (const m of mismatchSeeds) {
    reviews.push({
      review_id: `REV_${idCounter++}`,
      review_text: m.text,
      rating: m.rating,
      review_date: "2024-10-25",
      reviewer_id: `MISMATCH_USR_${idCounter}`,
      product_id: "PROD_WIRELESS_H1",
      helpful_votes: 1,
      verified_purchase: true
    });
  }

  // --------------------------------------------------------------------------
  // 7. CONTROLLED TEST CASE: NEAR-DUPLICATE REVIEWS (3 reviews)
  // High similarity token overlap (>85%) -> level: High -> Uncertain
  // --------------------------------------------------------------------------
  const nearDuplicateTexts = [
    "Outstanding battery longevity and exceptionally clear acoustic sound. Highly recommended to all prospective buyers seeking quality.",
    "Outstanding battery longevity and exceptionally clean acoustic sound. Highly recommended to all prospective buyers seeking quality.",
    "Outstanding battery longevity and exceptionally crisp acoustic sound. Highly recommended to all prospective buyers seeking quality."
  ];

  for (let i = 0; i < nearDuplicateTexts.length; i++) {
    reviews.push({
      review_id: `REV_${idCounter++}`,
      review_text: nearDuplicateTexts[i],
      rating: 5,
      review_date: "2024-11-08",
      reviewer_id: `NEAR_DUP_${i + 1}`,
      product_id: "PROD_WIRELESS_H1",
      helpful_votes: 0,
      verified_purchase: false
    });
  }

  // --------------------------------------------------------------------------
  // 8. CONTROLLED TEST CASE: PROMOTIONAL SPAM & COUPON SOLICITATIONS (3 reviews)
  // Explicit referral codes and solicitations -> Promotional Language (Uncertain)
  // --------------------------------------------------------------------------
  const promoTexts = [
    "Use promo code AUDIO20 for 20% discount on official checkout store! Amazing headphones buy now!",
    "Click my user profile link for promo code voucher coupon on this item! Best deal online!",
    "Apply discount code VIBE100 at official store for instant cashback on these headphones today!"
  ];

  for (let i = 0; i < promoTexts.length; i++) {
    reviews.push({
      review_id: `REV_${idCounter++}`,
      review_text: promoTexts[i],
      rating: 5,
      review_date: "2024-11-18",
      reviewer_id: `PROMO_BOT_${i + 1}`,
      product_id: "PROD_WIRELESS_H1",
      helpful_votes: 0,
      verified_purchase: false
    });
  }

  // --------------------------------------------------------------------------
  // 9. CONTROLLED TEST CASE: REVIEWER VELOCITY ANOMALY (4 reviews from 1 account)
  // Single reviewer posting 4 reviews on same product with uniform 5-star ratings
  // Triggers Unusual reviewer activity (Score 40 -> Uncertain)
  // --------------------------------------------------------------------------
  for (let i = 0; i < 4; i++) {
    reviews.push({
      review_id: `REV_${idCounter++}`,
      review_text: `Customer evaluation log entry #${i + 1}: Dependable daily audio performance and comfortable ear cushion fit.`,
      rating: 5,
      review_date: `2024-11-0${i + 1}`,
      reviewer_id: "USR_RAPID_BOT",
      product_id: "PROD_WIRELESS_H1",
      helpful_votes: 0,
      verified_purchase: false
    });
  }

  // --------------------------------------------------------------------------
  // 10. CONTROLLED TEST CASE: TEMPORAL BURST REVIEWS (17 reviews on 2024-11-20)
  // Baseline daily count is 1-2. A volume spike of 17 reviews on a single date
  // triggers the Temporal Anomaly detector cleanly!
  // --------------------------------------------------------------------------
  for (let i = 0; i < 17; i++) {
    reviews.push({
      review_id: `REV_${idCounter++}`,
      review_text: `Pleased with the sound output and battery life on item unit #${i + 1}. Good wireless headphones for daily listening.`,
      rating: 5,
      review_date: "2024-11-20", // Coordinated date burst
      reviewer_id: `BURST_USR_${i + 1}`,
      product_id: "PROD_WIRELESS_H1",
      helpful_votes: 0,
      verified_purchase: false
    });
  }

  // --------------------------------------------------------------------------
  // 11. CONTROLLED TEST CASE: MIXED-SIGNAL SUSPICIOUS REVIEWS (2 reviews)
  // Co-occurrence of multiple anomaly signals:
  // - Submitted on the burst date (2024-11-20)
  // - Written by the repeated reviewer (USR_RAPID_BOT)
  // - Contains repetitive phrasing & promo codes
  // -> Score > 80 -> Highly Suspicious
  // --------------------------------------------------------------------------
  const mixedSignalTexts = [
    "Amazing headphones amazing headphones amazing headphones! Use promo code MASSIVEDEAL on official site right now for instant discount voucher!",
    "Great product great product great product! Click my profile for promo code discount coupon on this exact model today!"
  ];

  for (let i = 0; i < 2; i++) {
    reviews.push({
      review_id: `REV_${idCounter++}`,
      review_text: mixedSignalTexts[i],
      rating: 5,
      review_date: "2024-11-20", // Burst date
      reviewer_id: "USR_RAPID_BOT", // Repeated reviewer
      product_id: "PROD_WIRELESS_H1",
      helpful_votes: 0,
      verified_purchase: false
    });
  }

  return reviews;
}

const allReviews = generateBalancedDataset();
const dataDir = path.join(__dirname, '..', 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

fs.writeFileSync(
  path.join(dataDir, 'demoReviews.json'),
  JSON.stringify(allReviews, null, 2),
  'utf-8'
);

console.log(`Successfully generated ${allReviews.length} calibrated demo reviews in data/demoReviews.json`);
