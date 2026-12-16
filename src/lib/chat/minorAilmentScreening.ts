import type { MinorAilmentId } from "./minorAilment";

/**
 * Yes / No questions a patient answers before a minor ailment goes to the
 * pharmacist. Any Yes stops the request and tells the patient where to go
 * instead; all No continues to "About you" and then to the pharmacist, who
 * speaks with the patient by video before prescribing.
 *
 * Symptoms are grouped into one "Do you have any of these?" question. Age,
 * gender and pregnancy are asked once for every condition, at the end.
 *
 * These questions screen; they do not diagnose. The pharmacist still
 * completes the full assessment with the patient.
 */

/** refer: see a doctor; urgent: get care now; monitor: no treatment needed, watch for symptoms. */
export type StopLevel = "refer" | "urgent" | "monitor";

export interface ScreeningQuestion {
  readonly id: string;
  readonly text: string;
  /** "Any of these" list shown under the question. */
  readonly items?: readonly string[];
  /** What a Yes means. Without it the question only chooses which cards follow. */
  readonly stop?: StopLevel;
  /** What to tell the patient instead of the general wording. */
  readonly stopMessage?: string;
  /** A scored multiple-choice question (no stop of its own; the card's score decides). */
  readonly choices?: readonly { readonly label: string; readonly value: number }[];
}

export interface ScreeningCard {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly questions: readonly ScreeningQuestion[];
  /** Shown only after this answer to an earlier question. */
  readonly showIf?: { readonly questionId: string; readonly answer: "yes" | "no" };
  /** Adds up the card's scored questions: at or above `urgent` → care now, at or above `refer` → see a doctor. */
  readonly scoreStop?: {
    readonly refer: number;
    readonly urgent: number;
    readonly referMessage: string;
    readonly urgentMessage: string;
  };
}

export interface ConditionScreening {
  /** Where the criteria come from, for the pharmacy's records. */
  readonly source: string;
  /** Younger than this many years (from the date of birth) → see a doctor. */
  readonly minAge?: number;
  /** Younger than this many months → see a doctor (for babies). */
  readonly minAgeMonths?: number;
  /** A Yes to "pregnant, or could be pregnant" (About you) → see a doctor. Planning a pregnancy never refers. */
  readonly pregnancyStop?: boolean;
  /** The patient is a child answered for by a parent (no pregnancy questions). */
  readonly forChild?: boolean;
  /** An age rule that depends on earlier answers (checked after About you). */
  readonly ageCheck?: {
    readonly stops: (years: number, answers: Readonly<Record<string, "yes" | "no">>) => boolean;
    readonly message: string;
  };
  /** Only for a confirmed pregnancy; without one the request stops with this message. */
  readonly pregnancyRequired?: { readonly message: string };
  readonly cards: readonly ScreeningCard[];
}

const ACNE: ConditionScreening = {
  source: "Pharmacist Assessment Record – Acne (Topical Treatment), April 22, 2025",
  minAge: 9,
  cards: [
    {
      id: "acne-urgent",
      title: "First, a safety check",
      body: "Answer Yes or No.",
      questions: [
        {
          id: "acne-urgent",
          text: "Did your breakouts start suddenly with severe, painful, deep bumps, along with a fever or joint pain?",
          stop: "urgent",
          stopMessage:
            "Breakouts that start suddenly with severe, painful, deep bumps and a fever or joint pain can be serious. Please go to an emergency department or an urgent care clinic now. A pharmacist can't treat this.",
        },
      ],
    },
    {
      id: "acne-symptoms",
      title: "Your symptoms",
      body: "Answer Yes if you have any one of these.",
      questions: [
        {
          id: "acne-symptoms",
          text: "Do you have any of these symptoms?",
          items: [
            "Your face or body is covered with many painful pimples, deep bumps, or widespread breakouts",
            "Permanent scarring or dark spots left by your acne",
            "New facial or body hair growth, irregular periods, or acne that started as an adult",
            "Persistent redness or flushing of your face",
            "Small bumps centred around hair follicles",
            "Bumps around your mouth or nose without blackheads",
            "Tiny white cysts around your eyes",
          ],
          stop: "refer",
        },
      ],
    },
    {
      id: "acne-more",
      title: "A few more questions",
      body: "Answer Yes or No to each question.",
      questions: [
        {
          id: "acne-medication",
          text: "Are you taking any prescription medicine that you think caused or worsened your breakouts?",
          stop: "refer",
        },
        {
          id: "acne-distress",
          text: "Is your skin causing you significant anxiety or emotional distress?",
          stop: "refer",
        },
        {
          id: "acne-oral",
          text: "Are you looking for prescription pills rather than creams or gels?",
          stop: "refer",
        },
        {
          id: "acne-treatment-failure",
          text: "Have you already tried two or more prescription or over-the-counter acne treatments properly, without good results?",
          stop: "refer",
        },
      ],
    },
  ],
};

const ALLERGIC_RHINITIS: ConditionScreening = {
  source: "Pharmacist Assessment – Allergic Rhinitis, 2023",
  minAge: 2,
  pregnancyStop: true,
  cards: [
    {
      id: "rhinitis-symptoms",
      title: "Your symptoms",
      body: "Answer Yes if you have any one of these.",
      questions: [
        {
          id: "rhinitis-red-flags",
          text: "Do you have any of these symptoms?",
          items: [
            "Shortness of breath or wheezing",
            "A headache, eye pain or face pain that won't go away",
            "Nose symptoms mainly on one side only (one nostril)",
          ],
          stop: "refer",
        },
      ],
    },
    {
      id: "rhinitis-health",
      title: "Your health",
      body: "Answer Yes if you have any one of these.",
      questions: [
        {
          id: "rhinitis-conditions",
          text: "Do you have any of these health problems?",
          items: [
            "Asthma that is not well controlled",
            "Sinus infections that keep coming back or last a long time",
            "A middle ear infection (otitis media)",
            "An underactive thyroid (hypothyroidism) that is not well controlled",
          ],
          stop: "refer",
        },
      ],
    },
    {
      id: "rhinitis-more",
      title: "A few more questions",
      body: "Answer Yes or No to each question.",
      questions: [
        {
          id: "rhinitis-new-medicine",
          text: "Did your symptoms start after you began a new medicine, for example aspirin (ASA), ibuprofen or another anti-inflammatory, a blood pressure medicine, or birth control pills?",
          stop: "refer",
        },
        {
          id: "rhinitis-treatment-failure",
          text: "Have you already tried two different allergy treatments, used properly, without good results?",
          stop: "refer",
        },
      ],
    },
  ],
};

const CALLUSES_CORNS: ConditionScreening = {
  source: "Calluses and Corns of the Foot – Pharmacist Assessment Record, June 2026",
  cards: [
    {
      id: "corns-red-flags",
      title: "First, a safety check",
      body: "Answer Yes if you have any one of these.",
      questions: [
        {
          id: "corns-red-flags",
          text: "Do you have any of these?",
          items: [
            "Sudden, severe pain that makes it hard to walk or do your daily activities",
            "A recent injury to the area",
            "Cracks or splits in the skin of the corn or callus",
            "Redness, warmth, swelling, fluid or pus, or a bad smell (signs of infection)",
          ],
          stop: "refer",
        },
      ],
    },
    {
      id: "corns-health",
      title: "Your health",
      body: "Answer Yes if you have any one of these.",
      questions: [
        {
          id: "corns-conditions",
          text: "Do you have any of these health problems?",
          items: [
            "Diabetes",
            "Poor blood flow to your feet, or less feeling in your feet",
            "A weakened immune system (for example from cancer treatment, an organ transplant, or medicines that lower your immunity)",
            "A condition that makes it hard to check or care for your own feet, such as limited mobility",
          ],
          stop: "refer",
        },
      ],
    },
    {
      id: "corns-other",
      title: "Could it be something else?",
      body: "Answer Yes if either of these sounds like yours.",
      questions: [
        {
          id: "corns-differential",
          text: "Does either of these describe your spot?",
          items: [
            "When filed down it shows tiny dark dots, or the normal skin lines no longer run across it",
            "Many small corn-like spots on parts of your feet that don't carry your weight, and it runs in your family",
          ],
          stop: "refer",
        },
      ],
    },
  ],
};

const CANKER_SORES: ConditionScreening = {
  source: "Pharmacist Assessment – Minor Oral Aphthous Ulcer (Canker Sore), November 9, 2023",
  cards: [
    {
      id: "canker-symptoms",
      title: "Your symptoms",
      body: "Answer Yes if you have any one of these.",
      questions: [
        {
          id: "canker-red-flags",
          text: "Do you have any of these?",
          items: [
            "Fever, sore throat, or joint pain",
            "Sores outside your mouth (for example on the outside of your lips, your genitals or your body), in your throat, or on the hard front part of the roof of your mouth",
            "Pain so bad it's hard to eat, drink or swallow",
            "A sore larger than 1 cm (about the width of your little fingernail)",
            "More than 5 sores at once",
            "A cluster of many tiny sores, which may have joined into one irregular sore",
            "A sore that has lasted more than 14 days",
          ],
          stop: "refer",
        },
      ],
    },
    {
      id: "canker-health",
      title: "Your health",
      body: "Answer Yes if you have any one of these.",
      questions: [
        {
          id: "canker-conditions",
          text: "Do you have any of these?",
          items: [
            "A weakened immune system, from an illness (such as HIV or cancer) or from medicines (such as high-dose steroids or chemotherapy)",
            "Behçet's disease, reactive arthritis (Reiter's syndrome), Crohn's disease or colitis, celiac disease, or lupus",
            "Radiation therapy",
          ],
          stop: "refer",
        },
      ],
    },
    {
      id: "canker-more",
      title: "A few more questions",
      body: "Answer Yes or No to each question.",
      questions: [
        {
          id: "canker-first-over-30",
          text: "Is this the first time you've ever had a canker sore, and are you 30 years or older?",
          stop: "refer",
        },
        {
          id: "canker-frequent",
          text: "Do you get canker sores more than 6 times a year?",
          stop: "refer",
        },
        {
          id: "canker-history",
          text: "Have you had mouth sores before that lasted more than 14 days or left scars?",
          stop: "refer",
        },
        {
          id: "canker-new-medicine",
          text: "Did the sores start after you began a new medicine, for example ibuprofen or another anti-inflammatory, a beta-blocker, or methotrexate?",
          stop: "refer",
        },
        {
          id: "canker-contact",
          text: "Has someone you've been in close contact with recently had the same kind of sores?",
          stop: "refer",
        },
        {
          id: "canker-treated",
          text: "Have you already used a treatment for these sores for 7 days without clear healing?",
          stop: "refer",
        },
      ],
    },
  ],
};

const COLD_SORES: ConditionScreening = {
  source: "Pharmacist Assessment – Cold Sore, March 12, 2024",
  minAge: 12,
  cards: [
    {
      id: "cold-sore-symptoms",
      title: "Your symptoms",
      body: "Answer Yes if you have any one of these, now or with past cold sores.",
      questions: [
        {
          id: "cold-sore-red-flags",
          text: "Do you have any of these?",
          items: [
            "Fever, headache, feeling generally unwell, or swollen glands",
            "A severe sore throat, or white patches or pus at the back of your throat",
            "A sore that has lasted more than 14 days",
            "A sore on or around your nose, or near your eye",
            "A sore that is very red, swollen, or has pus in it",
          ],
          stop: "refer",
        },
      ],
    },
    {
      id: "cold-sore-more",
      title: "A few more questions",
      body: "Answer Yes or No to each question.",
      questions: [
        {
          id: "cold-sore-location",
          text: "Is the sore somewhere other than on, or right next to, the edge of your lip?",
          stop: "refer",
        },
        {
          id: "cold-sore-immune",
          text: "Do you have a weakened immune system, from an illness (such as HIV, an organ transplant, or cancer) or from medicines (such as high-dose steroids, chemotherapy, or some biologic drugs)?",
          stop: "refer",
        },
        {
          id: "cold-sore-treated",
          text: "Were you treated for this cold sore in the last 7 days, and do you still have symptoms?",
          stop: "refer",
        },
      ],
    },
  ],
};

const CONJUNCTIVITIS: ConditionScreening = {
  source: "Pharmacist Assessment – Acute Conjunctivitis, October 13, 2023",
  cards: [
    {
      id: "eye-urgent",
      title: "First, a safety check",
      body: "Answer Yes if you have any one of these.",
      questions: [
        {
          id: "eye-urgent",
          text: "Do you have any of these?",
          items: [
            "Loss of vision, blurred vision, or seeing halos around lights",
            "Light hurts your eye so much, or it feels so gritty, that you can't keep it open",
            "Moderate or severe eye pain",
            "An injury to the eye (for example from a fingernail, a branch, or a mascara wand)",
            "A severe headache with nausea",
            "A pupil that looks a different size or shape than usual, or doesn't react to light",
            "A white or cloudy spot on the clear front of the eye",
          ],
          stop: "urgent",
          stopMessage:
            "Please get your eye checked today by an optometrist or a doctor, or go to an emergency department. A pharmacist can't treat this.",
        },
      ],
    },
    {
      id: "eye-signs",
      title: "Your eye",
      body: "Answer Yes if you have any one of these.",
      questions: [
        {
          id: "eye-signs",
          text: "Do you have any of these?",
          items: [
            "Redness in one spot, rather than across the white of the eye",
            "Redness mostly in a ring around the coloured part of the eye",
            "A rash or blisters around your eye, eyelid or nose",
            "Very heavy yellow or green discharge that came on very quickly",
            "Symptoms that have lasted longer than 4 weeks",
          ],
          stop: "refer",
          stopMessage: "Please see an optometrist or your doctor. This is outside what a pharmacist can treat for conjunctivitis.",
        },
      ],
    },
    {
      id: "eye-health",
      title: "Your health",
      body: "Answer Yes or No to each question.",
      questions: [
        {
          id: "eye-contacts",
          text: "Do you wear contact lenses?",
          stop: "refer",
          stopMessage:
            "Stop wearing your contact lenses now, and see an optometrist or your doctor. With contact lenses, a red eye needs to be checked by them.",
        },
        {
          id: "eye-disease",
          text: "Have you ever had an eye disease such as iritis, scleritis, keratitis, or angle-closure glaucoma? (Open-angle glaucoma that your eye doctor manages doesn't count.)",
          stop: "refer",
        },
        {
          id: "eye-conditions",
          text: "Do you have Sjögren's syndrome, rheumatoid arthritis, a thyroid problem, or rosacea?",
          stop: "refer",
        },
        {
          id: "eye-recurrent",
          text: "Do you often get red eyes that come and go?",
          stop: "refer",
        },
        {
          id: "eye-new-product",
          text: "Did your eye symptoms start after you began a new medicine or eye product, for example eye drops, contact lens solution, a beta-blocker, a bladder or allergy medicine, or birth control?",
          stop: "refer",
        },
      ],
    },
  ],
};

const DANDRUFF: ConditionScreening = {
  source: "Pharmacist Assessment – Dandruff (Mild, Scalp-Only Seborrheic Dermatitis), July 2, 2025",
  minAge: 10,
  cards: [
    {
      id: "dandruff-symptoms",
      title: "Your symptoms",
      body: "Answer Yes if you have any one of these.",
      questions: [
        {
          id: "dandruff-red-flags",
          text: "Do you have any of these?",
          items: [
            "Flaking or scaling somewhere other than your scalp (for example your face, eyebrows, ears or chest)",
            "Red or inflamed skin on your scalp",
            "More than a mild itch, or thick crusts or scales",
            "Pain, swelling, or fluid or pus on your scalp (signs of infection)",
          ],
          stop: "refer",
        },
      ],
    },
    {
      id: "dandruff-more",
      title: "A few more questions",
      body: "Answer Yes or No to each question.",
      questions: [
        {
          id: "dandruff-skin-history",
          text: "Have you ever had eczema, seborrheic dermatitis, psoriasis, or another skin condition on your scalp?",
          stop: "refer",
        },
        {
          id: "dandruff-treatment-failure",
          text: "Have you already tried 2 or more dandruff shampoos without good results?",
          stop: "refer",
        },
      ],
    },
  ],
};

const DERMATITIS: ConditionScreening = {
  source:
    "Pharmacist Assessment – Atopic Dermatitis (April 22, 2025) and Contact Dermatitis: Allergic and Irritant (October 21, 2024)",
  cards: [
    {
      id: "derm-type",
      title: "About your rash",
      body: "This helps your pharmacist know what kind of rash it is.",
      questions: [
        {
          id: "derm-contact",
          text: "Did the rash start after your skin touched something, for example a plant, a chemical, metal, a new soap or cream, or gloves?",
        },
      ],
    },
    {
      id: "derm-red-flags",
      title: "First, a safety check",
      body: "Answer Yes if you have any one of these.",
      questions: [
        {
          id: "derm-red-flags",
          text: "Do you have any of these?",
          items: [
            "Fever, chills, night sweats, or weight loss you can't explain",
            "Signs of infection: more swelling, redness, warmth or tenderness, or pus or fluid",
            "Large blisters, raw open areas, or ulcers",
            "A rash covering a large part of your body (more than about a third), or spreading beyond where it started",
          ],
          stop: "refer",
        },
      ],
    },
    {
      id: "derm-other",
      title: "Could it be something else?",
      body: "Answer Yes if your rash looks like any one of these.",
      questions: [
        {
          id: "derm-differential",
          text: "Does your rash look like any of these?",
          items: [
            "Thick, raised red patches with clear edges",
            "Red, greasy, scaly patches on the scalp, eyebrows, around the ears or nose, or on the chest or upper back",
            "A red, itchy ring that grows outward with clearer skin in the middle",
            "Small blisters that ooze and form honey-coloured crusts, often on the face",
            "A rash mainly on the soles of the feet, the palms, the armpits, the buttocks or the groin",
          ],
          stop: "refer",
        },
      ],
    },
    {
      id: "derm-more",
      title: "A few more questions",
      body: "Answer Yes or No to each question.",
      questions: [
        {
          id: "derm-close-contact",
          text: "Has anyone you're in close contact with had a similar rash recently?",
          stop: "refer",
        },
        {
          id: "derm-new-medicine",
          text: "Did the rash start after you began a new medicine or skin product?",
          stop: "refer",
        },
        {
          id: "derm-sun",
          text: "Have you been in the sun recently while taking a medicine that makes your skin sensitive to sunlight?",
          stop: "refer",
        },
        {
          id: "derm-steroid-failure",
          text: "Have you used a steroid cream for this rash that didn't clear it up, or made it worse?",
          stop: "refer",
        },
      ],
    },
    {
      id: "derm-contact-impact",
      title: "One more question",
      body: "Answer Yes or No.",
      showIf: { questionId: "derm-contact", answer: "yes" },
      questions: [
        {
          id: "derm-contact-impact",
          text: "Is the itching or pain so bad that it keeps you from sleeping or doing your usual activities?",
          stop: "refer",
        },
      ],
    },
  ],
};

const DIAPER_DERMATITIS: ConditionScreening = {
  source: "Pharmacist Assessment – Diaper Dermatitis, October 6, 2023",
  forChild: true,
  cards: [
    {
      id: "diaper-red-flags",
      title: "First, a safety check",
      body: "Answer Yes if your child has any one of these.",
      questions: [
        {
          id: "diaper-red-flags",
          text: "Does your child have any of these?",
          items: [
            "Pus, blisters, or open sores that came on suddenly",
            "A rash that is bleeding, raw, or looks severe",
            "Fever, nausea or vomiting",
            "Big changes in behaviour, such as much worse sleep, crying a lot, or being unusually sleepy or floppy",
            "A rash outside the diaper area, for example on the hands, feet or other skin folds",
          ],
          stop: "refer",
        },
      ],
    },
    {
      id: "diaper-more",
      title: "A few more questions",
      body: "Answer Yes or No to each question.",
      questions: [
        {
          id: "diaper-immune",
          text: "Does your child have a weakened immune system, from an illness or from medicines such as high-dose steroids or chemotherapy?",
          stop: "refer",
        },
        {
          id: "diaper-recurrent",
          text: "Does the diaper rash keep coming back, with no rash-free time in between?",
          stop: "refer",
        },
        {
          id: "diaper-treatment-failure",
          text: "Have you treated this rash for 7 days without it getting better, or for 14 days without it clearing?",
          stop: "refer",
        },
        {
          id: "diaper-contact",
          text: "Has your child been in contact with other people who have a similar rash?",
          stop: "refer",
        },
      ],
    },
  ],
};

const DRY_EYE: ConditionScreening = {
  source: "Dry Eye – Pharmacist Assessment Record, June 2026",
  cards: [
    {
      id: "dry-eye-urgent",
      title: "First, a safety check",
      body: "Answer Yes if you have any one of these.",
      questions: [
        {
          id: "dry-eye-urgent",
          text: "Do you have any of these?",
          items: [
            "Eye pain",
            "Loss of vision",
            "Unusual blinking, or you can't fully close your eyes",
            "A recent injury to the eye",
          ],
          stop: "urgent",
          stopMessage:
            "Please get your eye checked today by an optometrist or a doctor, or go to an emergency department. A pharmacist can't treat this.",
        },
      ],
    },
    {
      id: "dry-eye-other",
      title: "Could it be something else?",
      body: "Answer Yes if you have any one of these.",
      questions: [
        {
          id: "dry-eye-differential",
          text: "Do you have any of these?",
          items: [
            "Symptoms that started suddenly, or after an eye injury or infection",
            "Thick or yellow-green discharge",
            "Itching as the main symptom, especially around allergy season",
            "A recent cold or illness, or contact with someone who has a red eye",
            "A dry mouth as well as dry eyes, sometimes with joint pain",
          ],
          stop: "refer",
          stopMessage: "Please see an optometrist or your doctor. This needs an eye exam before treatment.",
        },
      ],
    },
    {
      id: "dry-eye-more",
      title: "One more question",
      body: "Answer Yes or No.",
      questions: [
        {
          id: "dry-eye-treatment-failure",
          text: "Have you already tried two or more different kinds of lubricating eye drops without enough relief?",
          stop: "refer",
          stopMessage: "Please see an optometrist or your doctor. They can check your eyes and offer other treatments.",
        },
      ],
    },
  ],
};

const DYSMENORRHEA: ConditionScreening = {
  source: "Pharmacist Assessment Record – Primary Dysmenorrhea, April 1, 2025",
  pregnancyStop: true,
  cards: [
    {
      id: "period-red-flags",
      title: "Your symptoms",
      body: "Answer Yes if you have any one of these.",
      questions: [
        {
          id: "period-red-flags",
          text: "Do you have any of these?",
          items: [
            "Pain or bleeding between your periods",
            "A change in how bad the pain is, its pattern, or your period flow, smell or colour",
            "Pain on one side, or not in the middle of your lower belly",
            "Fever or chills",
            "Pain during sex, very heavy periods, bleeding after sex, or unusual vaginal discharge",
            "A lump you can feel in your belly or pelvis",
          ],
          stop: "refer",
        },
      ],
    },
    {
      id: "period-health",
      title: "Your health",
      body: "Answer Yes if you have any one of these.",
      questions: [
        {
          id: "period-conditions",
          text: "Do you have any of these?",
          items: [
            "Endometriosis, ovarian cysts, uterine fibroids, polyps, or pelvic inflammatory disease (PID)",
            "An IUD or hormonal IUS put in within the last year",
          ],
          stop: "refer",
        },
      ],
    },
    {
      id: "period-history",
      title: "Your periods",
      body: "Answer Yes or No to each question.",
      questions: [
        {
          id: "period-early-onset",
          text: "Did your painful periods start within 6 months of your very first period?",
          stop: "refer",
        },
        {
          id: "period-new-pain",
          text: "Did your periods become painful after at least 2 years of pain-free periods?",
          stop: "refer",
        },
        {
          id: "period-treatment-failure",
          text: "Have you used birth control, an anti-inflammatory (such as ibuprofen or naproxen), or both, properly for 3 cycles without enough relief?",
          stop: "refer",
        },
      ],
    },
  ],
};

const GERD: ConditionScreening = {
  source: "Pharmacist Assessment – Gastroesophageal Reflux Disease (GERD), November 2, 2023",
  minAge: 18,
  cards: [
    {
      id: "gerd-urgent",
      title: "First, a safety check",
      body: "Answer Yes or No to each question.",
      questions: [
        {
          id: "gerd-chest-pain",
          text: "Do you have chest pain that spreads to your shoulder, neck or arm, or chest pain with shortness of breath or sweating?",
          stop: "urgent",
          stopMessage: "This could be a heart problem. Call 911 or go to an emergency department now.",
        },
        {
          id: "gerd-bleeding",
          text: "Are you vomiting blood, or passing black, tarry stools?",
          stop: "urgent",
          stopMessage: "This can be a sign of bleeding in your stomach or bowel. Please go to an emergency department now.",
        },
      ],
    },
    {
      id: "gerd-symptoms",
      title: "Your symptoms",
      body: "Answer Yes if you have any one of these.",
      questions: [
        {
          id: "gerd-red-flags",
          text: "Do you have any of these?",
          items: [
            "A feeling of fullness, or pain in your belly",
            "Vomiting that keeps coming back or lasts more than 7 days",
            "Weight loss you can't explain",
            "Difficulty or pain when swallowing, especially solid food",
            "A cough that won't go away, frequent throat clearing, choking, wheezing, shortness of breath, hoarseness, or a sore throat",
            "Severe symptoms that often get in the way of daily activities or wake you at night",
          ],
          stop: "refer",
        },
      ],
    },
    {
      id: "gerd-more",
      title: "A few more questions",
      body: "Answer Yes or No to each question.",
      questions: [
        {
          id: "gerd-over-50",
          text: "Are you older than 50, and are these symptoms new, or getting worse or more frequent?",
          stop: "refer",
        },
        {
          id: "gerd-family-cancer",
          text: "Has a parent, brother, sister or child had cancer of the stomach, esophagus or bowel?",
          stop: "refer",
        },
        {
          id: "gerd-recurrent",
          text: "Did your symptoms come back within 90 days after stopping a GERD treatment that worked?",
          stop: "refer",
        },
        {
          id: "gerd-new-medicine",
          text: "Did your heartburn start or get worse after you began a new medicine?",
          stop: "refer",
        },
        {
          id: "gerd-ppi-failure",
          text: "Have you taken an acid-reducing medicine such as pantoprazole, omeprazole or esomeprazole once a day for 4 weeks without enough relief?",
          stop: "refer",
        },
      ],
    },
  ],
};

const HEAD_LICE: ConditionScreening = {
  source: "Head Lice – Pharmacist Assessment Record, June 2026",
  cards: [
    {
      id: "lice-other",
      title: "Could it be something else?",
      body: "Answer Yes if any one of these is true for the person with lice.",
      questions: [
        {
          id: "lice-differential",
          text: "Are any of these true?",
          items: [
            "There is itching or flaking, but no live lice or eggs (nits) stuck close to the scalp have been seen",
            "A red, sore or crusted rash on the scalp, or pus-filled bumps around the hairs",
            "Round scaly patches or patches of hair loss on the scalp",
          ],
          stop: "refer",
          stopMessage: "Please see your doctor to find out what is causing this. Head lice treatment only helps when live lice or eggs are found.",
        },
      ],
    },
    {
      id: "lice-more",
      title: "One more question",
      body: "Answer Yes or No.",
      questions: [
        {
          id: "lice-treatment-failure",
          text: "Have lice come back or kept going even after proper treatment with two or more different lice products?",
          stop: "refer",
        },
      ],
    },
  ],
};

const HEMORRHOIDS: ConditionScreening = {
  source: "Pharmacist Assessment – Hemorrhoids",
  minAge: 12,
  cards: [
    {
      id: "hemorrhoid-red-flags",
      title: "First, a safety check",
      body: "Answer Yes if you have any one of these.",
      questions: [
        {
          id: "hemorrhoid-red-flags",
          text: "Do you have any of these?",
          items: [
            "Black, tarry stools, or blood mixed into your stool",
            "Severe pain",
            "Frequent episodes of bleeding",
            "Weight loss you can't explain",
            "A lump that you have to push back in, or that won't go back in",
          ],
          stop: "refer",
        },
      ],
    },
    {
      id: "hemorrhoid-health",
      title: "Your health",
      body: "Answer Yes if you have any one of these.",
      questions: [
        {
          id: "hemorrhoid-conditions",
          text: "Do you have any of these?",
          items: [
            "Inflammatory bowel disease (Crohn's disease or ulcerative colitis)",
            "You or a family member has had bowel (colorectal) cancer or polyps",
          ],
          stop: "refer",
        },
      ],
    },
    {
      id: "hemorrhoid-more",
      title: "A few more questions",
      body: "Answer Yes or No to each question.",
      questions: [
        {
          id: "hemorrhoid-over-50",
          text: "Are you older than 50, and did these symptoms start recently?",
          stop: "refer",
        },
        {
          id: "hemorrhoid-treatment-failure",
          text: "Have you used a hemorrhoid treatment for 7 days without improvement?",
          stop: "refer",
        },
      ],
    },
  ],
};

const IMPETIGO: ConditionScreening = {
  source: "Pharmacist Assessment Record – Nonbullous Impetigo, April 22, 2025",
  minAgeMonths: 2,
  cards: [
    {
      id: "impetigo-red-flags",
      title: "First, a safety check",
      body: "Answer Yes if you have any one of these.",
      questions: [
        {
          id: "impetigo-red-flags",
          text: "Do you have any of these?",
          items: [
            "Fever, tiredness, or chills",
            "More than 10 sores, or sores spread over more than 2 or 3 small patches",
            "Small, shallow sores that look \"punched out\", may have pus, or have a thick black-brown crust",
            "Soft blisters that grow quickly and break, leaving a thin brown crust",
            "The sores are where you already have a skin condition (such as eczema, shingles or scabies) or a significant injury such as a burn",
          ],
          stop: "refer",
        },
      ],
    },
    {
      id: "impetigo-more",
      title: "A few more questions",
      body: "Answer Yes or No to each question.",
      questions: [
        {
          id: "impetigo-immune",
          text: "Do you have a weakened immune system, from an illness or from medicines?",
          stop: "refer",
        },
        {
          id: "impetigo-recurrent",
          text: "Have you had another skin infection within the last few months?",
          stop: "refer",
        },
        {
          id: "impetigo-treatment-failure",
          text: "Are you already using an antibiotic cream for these sores, with no improvement after 1 to 2 days?",
          stop: "refer",
        },
        {
          id: "impetigo-others",
          text: "Do other people in the same home, school or daycare have the same sores?",
          stop: "refer",
        },
      ],
    },
  ],
};

const INSECT_BITES: ConditionScreening = {
  source: "Pharmacist Assessment – Insect Bites and Stings, October 16, 2023",
  cards: [
    {
      id: "bite-urgent",
      title: "First, a safety check",
      body: "Answer Yes if you have any one of these.",
      questions: [
        {
          id: "bite-anaphylaxis",
          text: "Since the bite or sting, do you have any of these?",
          items: [
            "Trouble breathing, coughing, wheezing, or shortness of breath",
            "Trouble swallowing, or a full feeling in your mouth or throat",
            "Swelling of your lips, mouth, tongue, throat, eyes or ears",
            "Nausea, stomach cramps or diarrhea",
            "Feeling faint, dizzy or confused",
            "A racing heartbeat",
          ],
          stop: "urgent",
          stopMessage:
            "This can be a severe allergic reaction. Call 911 now. If you have an epinephrine auto-injector (such as an EpiPen), use it.",
        },
      ],
    },
    {
      id: "bite-reaction",
      title: "Your reaction",
      body: "Answer Yes if you have any one of these.",
      questions: [
        {
          id: "bite-red-flags",
          text: "Do you have any of these?",
          items: [
            "Swelling or redness spreading well beyond the bite or sting (more than 10 cm across, about the width of your palm)",
            "Joint pain, severe itching or hives, or a fever",
            "A reaction lasting longer than 7 days",
            "Redness around the bite that grows over a few days, or looks like a bull's-eye (possible Lyme disease)",
            "Many stings, or stings one after another",
            "Signs of infection: pus, worsening redness, swelling or pain, warmth, or fever",
          ],
          stop: "refer",
        },
      ],
    },
    {
      id: "bite-more",
      title: "A few more questions",
      body: "Answer Yes or No to each question.",
      questions: [
        {
          id: "bite-severe-history",
          text: "Have you ever had a severe reaction to an insect bite or sting (very large swelling, or an allergic reaction affecting your whole body)?",
          stop: "refer",
          stopMessage:
            "Please see your doctor. After a severe reaction in the past, you may need an epinephrine auto-injector and an allergy assessment. If you have trouble breathing or swelling of your face or throat, call 911.",
        },
        {
          id: "bite-new-medicine",
          text: "Did the rash or hives start after you began a new medicine?",
          stop: "refer",
        },
      ],
    },
  ],
};

const JOCK_ITCH: ConditionScreening = {
  source: "Pharmacist Assessment – Tinea Cruris (Jock Itch), December 13, 2023",
  minAge: 2,
  cards: [
    {
      id: "jock-red-flags",
      title: "Your symptoms",
      body: "Answer Yes if you have any one of these.",
      questions: [
        {
          id: "jock-red-flags",
          text: "Do you have any of these?",
          items: [
            "Fever, tiredness, swollen glands, or feeling generally unwell",
            "A rash that is very widespread or very inflamed",
            "A rash that is weeping or leaking pus",
            "A rash that is painful, or stops you from doing your normal activities",
          ],
          stop: "refer",
        },
      ],
    },
    {
      id: "jock-more",
      title: "A few more questions",
      body: "Answer Yes or No to each question.",
      questions: [
        {
          id: "jock-diabetes",
          text: "Do you have diabetes that is not well controlled or is advanced?",
          stop: "refer",
        },
        {
          id: "jock-immune",
          text: "Do you have a weakened immune system, from an illness or from medicines?",
          stop: "refer",
        },
        {
          id: "jock-recurrent",
          text: "Do you often get jock itch or other fungal skin infections that keep coming back?",
          stop: "refer",
        },
        {
          id: "jock-not-cleared",
          text: "Did you have jock itch in the last 6 weeks that didn't fully clear, even with proper treatment?",
          stop: "refer",
        },
        {
          id: "jock-treatment-failure",
          text: "Have you used a treatment properly for 1 week with no improvement, or the rash getting worse?",
          stop: "refer",
        },
      ],
    },
  ],
};

const HEADACHE: ConditionScreening = {
  source: "Pharmacist Assessment – Tension-Type Headache (Acute), February 1, 2024",
  minAge: 6,
  cards: [
    {
      id: "headache-urgent",
      title: "First, a safety check",
      body: "Answer Yes if any one of these is true.",
      questions: [
        {
          id: "headache-emergency",
          text: "Do you have any of these?",
          items: [
            "The worst headache of your life",
            "A headache that came on suddenly and reached its worst within a minute",
            "Fever with a stiff neck",
            "A recent injury to your head or neck",
            "Weakness, numbness or loss of movement, trouble speaking, shaking you can't control, or passing out",
            "Changes in your vision, such as blurred or double vision, losing vision, or one painful red eye",
            "Confusion, or changes in your thinking, personality or mood",
            "A headache that started with exercise, sex, coughing or changing position, and that's new for you",
            "A headache very different from your usual ones (how bad it is, its pattern, or how often)",
            "You're older than 50 and the side of your head near your ear (the temple) is tender",
          ],
          stop: "urgent",
          stopMessage: "Please go to an emergency department now. Call 911 if symptoms are severe or getting worse.",
        },
        {
          id: "headache-pregnancy",
          text: "Are you pregnant, or did you have a baby in the last 12 weeks, and is this headache severe, new, or unlike your usual headaches?",
          stop: "urgent",
          stopMessage: "Please go to an emergency department now. During pregnancy and after birth, this kind of headache needs to be checked right away.",
        },
      ],
    },
    {
      id: "headache-health",
      title: "Your health",
      body: "Answer Yes if you have any one of these.",
      questions: [
        {
          id: "headache-conditions",
          text: "Do you have any of these?",
          items: [
            "Brain cancer in the past, or any cancer now",
            "A weakened immune system (such as HIV) or Lyme disease, and this headache is new or unusual for you",
          ],
          stop: "refer",
        },
      ],
    },
    {
      id: "headache-other",
      title: "Other symptoms",
      body: "Answer Yes if you have any one of these with your headaches.",
      questions: [
        {
          id: "headache-differential",
          text: "Do you have any of these?",
          items: [
            "Warning signs before the headache, such as flashing lights, zigzag lines or tingling, or feeling drained afterwards (possible migraine)",
            "Frequent, sudden, severe pain on one side, around or above your eye or at your temple",
            "Pain near a recent shingles rash",
            "Pain in your face or jaw, or a jaw that locks, clicks, or makes chewing hard",
            "A sinus infection, a tooth abscess or an ear infection",
          ],
          stop: "refer",
        },
      ],
    },
    {
      id: "headache-more",
      title: "A few more questions",
      body: "Answer Yes or No to each question.",
      questions: [
        {
          id: "headache-first-over-50",
          text: "Are you older than 50, and is this the first headache like this you've had?",
          stop: "refer",
        },
        {
          id: "headache-overuse",
          text: "For the last 3 months, have you taken pain relievers on 15 or more days a month, or migraine medicines (triptans), opioids or ergots on 10 or more days a month?",
          stop: "refer",
        },
        {
          id: "headache-substance-change",
          text: "Did this headache start after you started, changed or stopped a medicine, or cut down on caffeine or alcohol?",
          stop: "refer",
        },
      ],
    },
  ],
};

const SPRAINS_STRAINS: ConditionScreening = {
  source: "Pharmacist Assessment – Acute Musculoskeletal Strains and Sprains, March 18, 2024",
  minAge: 2,
  cards: [
    {
      id: "sprain-red-flags",
      title: "First, a safety check",
      body: "Answer Yes if you have any one of these.",
      questions: [
        {
          id: "sprain-red-flags",
          text: "Do you have any of these?",
          items: [
            "A joint that looks misshapen or moves abnormally, weakness in an arm or leg, or you can't put weight on it",
            "The injury came from a serious fall or accident, or you think a bone may be broken",
            "Severe pain (7 or more out of 10), or pain that gets in the way of your daily life",
            "Pain that is getting worse, or feels different than before",
            "Significant pain or swelling in your calf or leg that isn't from a clear injury",
            "Nausea, vomiting, fever, or feeling generally unwell",
            "Pain in your belly or pelvis (not period pain)",
          ],
          stop: "refer",
        },
      ],
    },
    {
      id: "sprain-more",
      title: "A few more questions",
      body: "Answer Yes or No to each question.",
      questions: [
        {
          id: "sprain-duration",
          text: "Has the pain lasted more than 2 weeks, or not improved after 7 days of treatment?",
          stop: "refer",
        },
        {
          id: "sprain-no-injury",
          text: "Did the pain start without an injury or overuse, for example it just came on by itself?",
          stop: "refer",
        },
      ],
    },
  ],
};

const NASAL_CONGESTION: ConditionScreening = {
  source: "Upper Respiratory Tract Symptoms (Nasal Congestion, Cough, Sore Throat, Viral Rhinitis) – Pharmacist Assessment Record, June 2026",
  cards: [
    {
      id: "cold-urgent",
      title: "First, a safety check",
      body: "Answer Yes if you have any one of these.",
      questions: [
        {
          id: "cold-emergency",
          text: "Do you have any of these?",
          items: [
            "Difficulty breathing",
            "Signs of dehydration, such as being very thirsty, peeing much less, or feeling dizzy",
            "Difficulty swallowing",
            "Being very drowsy, hard to wake, or very irritable",
            "A seizure",
            "A severe headache, with or without a stiff neck",
            "Looking or feeling severely ill",
            "A rash of tiny red or purple dots that don't fade when you press on them",
          ],
          stop: "urgent",
          stopMessage: "Please go to an emergency department now. Call 911 if breathing is very difficult.",
        },
      ],
    },
    {
      id: "cold-symptoms",
      title: "Your symptoms",
      body: "Answer Yes if you have any one of these.",
      questions: [
        {
          id: "cold-assessment",
          text: "Do you have any of these?",
          items: [
            "A fever of 38°C (100.4°F) or higher",
            "Getting worse, or a new fever, after the first few days of being sick",
            "Symptoms lasting 10 days or more without getting better, or getting better and then worse again",
            "A sudden high fever with body aches and chills, shortness of breath, or a loss of smell or taste (possible flu or COVID-19)",
            "A very sore throat without a cough or runny nose",
            "Ear pain, chest pain, or a cough with coloured phlegm and shortness of breath",
            "A flare-up of your asthma or COPD",
          ],
          stop: "refer",
        },
      ],
    },
    {
      id: "cold-health",
      title: "One more question",
      body: "Answer Yes or No.",
      questions: [
        {
          id: "cold-complex",
          text: "Do you have a weakened immune system, or a serious health condition that makes it harder to fight infections?",
          stop: "refer",
        },
      ],
    },
  ],
};

const NAUSEA_PREGNANCY: ConditionScreening = {
  source: "Pharmacist Assessment – Mild Nausea and Vomiting of Pregnancy (NVP), 2023; modified PUQE score",
  pregnancyRequired: {
    message:
      "This service is for nausea and vomiting in a confirmed pregnancy. Please take a pregnancy test, and see your doctor, nurse practitioner or midwife about your symptoms.",
  },
  cards: [
    {
      id: "nvp-urgent",
      title: "First, a safety check",
      body: "Answer Yes if you have any one of these.",
      questions: [
        {
          id: "nvp-emergency",
          text: "Do you have any of these?",
          items: [
            "Signs of dehydration for more than 12 hours: very thirsty, peeing rarely, dark urine, very tired, dizzy or confused",
            "You haven't been able to keep any food or fluids down for more than 12 hours",
            "Vomiting that won't stop, or you are losing weight",
            "Yellow-green or bloody vomit",
          ],
          stop: "urgent",
          stopMessage: "Please go to an emergency department now. These symptoms need care today to protect you and your pregnancy.",
        },
      ],
    },
    {
      id: "nvp-symptoms",
      title: "Your symptoms",
      body: "Answer Yes if you have any one of these.",
      questions: [
        {
          id: "nvp-atypical",
          text: "Along with the nausea, do you have any of these?",
          items: [
            "Belly pain or tenderness (other than from retching)",
            "Fever or headache",
            "Changes in your vision",
            "Diarrhea or a change in your bowel habits",
            "Pain or burning when you pee, or peeing more often",
            "Vaginal bleeding",
          ],
          stop: "refer",
          stopMessage: "Please see your doctor, nurse practitioner or midwife soon. These symptoms need to be checked.",
        },
      ],
    },
    {
      id: "nvp-puqe",
      title: "How much it affects you",
      body: "Choose the answer that fits best, since the start of your pregnancy.",
      scoreStop: {
        refer: 7,
        urgent: 13,
        referMessage:
          "Your nausea and vomiting are more than mild, so a pharmacist can't treat them. Please see your doctor, nurse practitioner or midwife soon.",
        urgentMessage:
          "Your nausea and vomiting are severe. Please go to an emergency department now, or call your doctor, nurse practitioner or midwife right away.",
      },
      questions: [
        {
          id: "nvp-puqe-nausea",
          text: "On an average day, how long do you feel nauseated or sick to your stomach?",
          choices: [
            { label: "Not at all", value: 1 },
            { label: "1 hour or less", value: 2 },
            { label: "2 to 3 hours", value: 3 },
            { label: "4 to 6 hours", value: 4 },
            { label: "More than 6 hours", value: 5 },
          ],
        },
        {
          id: "nvp-puqe-vomiting",
          text: "On an average day, how many times do you vomit (throw up)?",
          choices: [
            { label: "I don't throw up", value: 1 },
            { label: "1 to 2 times", value: 2 },
            { label: "3 to 4 times", value: 3 },
            { label: "5 to 6 times", value: 4 },
            { label: "7 or more times", value: 5 },
          ],
        },
        {
          id: "nvp-puqe-retching",
          text: "On an average day, how many times do you have dry heaves (retching without bringing anything up)?",
          choices: [
            { label: "None", value: 1 },
            { label: "1 to 2 times", value: 2 },
            { label: "3 to 4 times", value: 3 },
            { label: "5 to 6 times", value: 4 },
            { label: "7 or more times", value: 5 },
          ],
        },
      ],
    },
    {
      id: "nvp-more",
      title: "A few more questions",
      body: "Answer Yes or No to each question.",
      questions: [
        {
          id: "nvp-late-onset",
          text: "Did the nausea and vomiting start after 9 weeks of pregnancy?",
          stop: "refer",
        },
        {
          id: "nvp-medicines",
          text: "Are you unable to keep down medicines you need for other health conditions (including iron)?",
          stop: "refer",
        },
        {
          id: "nvp-nutrition",
          text: "Are you unable to eat or drink enough because of your symptoms?",
          stop: "refer",
        },
        {
          id: "nvp-iron",
          text: "Have you been diagnosed with low iron (iron deficiency anemia) and can't take iron supplements?",
          stop: "refer",
        },
        {
          id: "nvp-treatment-failure",
          text: "Have you already tried 2 nausea treatments, alone or together, without enough relief?",
          stop: "refer",
        },
      ],
    },
  ],
};

const ORAL_THRUSH: ConditionScreening = {
  source: "Pharmacist Assessment – Oral Candidiasis (Thrush), November 22, 2023",
  ageCheck: {
    // Babies up to 1 and adults 65+ may be treated; ages in between need a known trigger.
    stops: (years, answers) => years >= 1 && years < 65 && answers["thrush-trigger"] !== "yes",
    message:
      "At this age, thrush without a recent antibiotic or a steroid inhaler needs a doctor to check the cause. Please book a visit with your doctor or nurse practitioner.",
  },
  cards: [
    {
      id: "thrush-symptoms",
      title: "Your symptoms",
      body: "Answer Yes if you have any one of these.",
      questions: [
        {
          id: "thrush-red-flags",
          text: "Do you have any of these?",
          items: [
            "Mouth patches that have lasted more than 3 weeks",
            "Similar patches or sores somewhere else on the body",
            "Open sores or blisters in the mouth",
            "White patches that look scaly, or have a lacy or striped pattern",
            "A sore mouth with widespread redness or blisters that started after a new medicine",
          ],
          stop: "refer",
        },
      ],
    },
    {
      id: "thrush-health",
      title: "Your health",
      body: "Answer Yes if you have any one of these.",
      questions: [
        {
          id: "thrush-conditions",
          text: "Do you have any of these?",
          items: [
            "You wear dentures",
            "A recent burn inside your mouth",
            "A weakened immune system, from an illness or from medicines",
            "Chemotherapy",
          ],
          stop: "refer",
        },
      ],
    },
    {
      id: "thrush-more",
      title: "A few more questions",
      body: "Answer Yes or No to each question.",
      questions: [
        {
          id: "thrush-treatment-failure",
          text: "Are you already treating this thrush, with no improvement after 7 days or not cleared after 14 days?",
          stop: "refer",
        },
        {
          id: "thrush-trigger",
          text: "In the last 2 weeks, have you taken an antibiotic, or do you use a steroid inhaler (puffer)?",
        },
      ],
    },
  ],
};

const RINGWORM: ConditionScreening = {
  source: "Pharmacist Assessment – Tinea Corporis (Ringworm), December 13, 2023",
  minAge: 2,
  cards: [
    {
      id: "ringworm-red-flags",
      title: "Your symptoms",
      body: "Answer Yes if you have any one of these.",
      questions: [
        {
          id: "ringworm-red-flags",
          text: "Do you have any of these?",
          items: [
            "Fever, tiredness, swollen glands, or feeling generally unwell",
            "A patch larger than 5 cm (about 2 inches), or many patches",
            "A rash that is very inflamed, weeping or leaking pus",
            "A rash that is painful, or stops you from doing your normal activities",
          ],
          stop: "refer",
        },
      ],
    },
    {
      id: "ringworm-more",
      title: "A few more questions",
      body: "Answer Yes or No to each question.",
      questions: [
        {
          id: "ringworm-diabetes",
          text: "Do you have diabetes that is not well controlled or is advanced?",
          stop: "refer",
        },
        {
          id: "ringworm-immune",
          text: "Do you have a weakened immune system, from an illness or from medicines?",
          stop: "refer",
        },
        {
          id: "ringworm-recurrent",
          text: "Do you often get ringworm or other fungal skin infections that keep coming back?",
          stop: "refer",
        },
        {
          id: "ringworm-not-cleared",
          text: "Did you have ringworm in the last 6 weeks that didn't fully clear, even with proper treatment?",
          stop: "refer",
        },
        {
          id: "ringworm-treatment-failure",
          text: "Have you used a treatment properly for 1 week with no improvement, or the rash getting worse?",
          stop: "refer",
        },
      ],
    },
  ],
};

const TICK_BITES: ConditionScreening = {
  source: "Lyme Disease Prophylaxis – Pharmacist Assessment Record, June 2026",
  cards: [
    {
      id: "tick-exposure",
      title: "About the tick bite",
      body: "Answer Yes or No to each question.",
      questions: [
        {
          id: "tick-too-late",
          text: "Was the tick removed more than 72 hours (3 days) ago?",
          stop: "monitor",
          stopMessage:
            "Preventive treatment only works if it's started within 72 hours of removing the tick. For the next 30 days, watch for fever, headache, tiredness, aching joints or muscles, or a spreading red rash (often like a bull's-eye), and see your doctor if any appear.",
        },
        {
          id: "tick-short-attachment",
          text: "Was the tick attached for less than 36 hours — for example you found it within a day, and it was flat, not swollen with blood?",
          stop: "monitor",
          stopMessage:
            "A tick attached for less than 36 hours rarely spreads Lyme disease, so preventive treatment isn't needed. For the next 30 days, watch for fever, headache, tiredness, aching joints or muscles, or a spreading red rash (often like a bull's-eye), and see your doctor if any appear.",
        },
      ],
    },
    {
      id: "tick-symptoms",
      title: "Your symptoms",
      body: "Answer Yes if you have any one of these.",
      questions: [
        {
          id: "tick-lyme-symptoms",
          text: "Since the bite, do you have any of these?",
          items: [
            "Fever or headache",
            "Feeling generally unwell",
            "Joint pain that moves from joint to joint, or muscle aches",
            "A red rash that spreads out from the bite, often like a bull's-eye",
            "Swollen glands",
            "Numbness, weakness, a drooping face, or other nerve symptoms",
          ],
          stop: "refer",
          stopMessage:
            "These can be early signs of Lyme disease, which needs a doctor's assessment and treatment. Please book a visit with your doctor or nurse practitioner soon.",
        },
        {
          id: "tick-infected",
          text: "Does the bite look infected (pus, spreading redness, warmth, or more pain)?",
          stop: "refer",
        },
      ],
    },
  ],
};

const PINWORMS: ConditionScreening = {
  source: "Pharmacist Assessment – Pinworm Infection, 2023",
  minAge: 2,
  pregnancyStop: true,
  cards: [
    {
      id: "pinworm-red-flags",
      title: "First, a safety check",
      body: "Answer Yes if the person with pinworms has any one of these.",
      questions: [
        {
          id: "pinworm-red-flags",
          text: "Are there any of these?",
          items: [
            "Fever, poor appetite or weight loss, night sweats, or feeling very tired",
            "Belly pain, severe diarrhea, or blood in the stool",
            "Pain when peeing, peeing much less, or a change in the colour of urine or stool",
            "Broken or infected skin from scratching",
          ],
          stop: "refer",
        },
      ],
    },
    {
      id: "pinworm-other",
      title: "Could it be something else?",
      body: "Answer Yes if there is any one of these.",
      questions: [
        {
          id: "pinworm-differential",
          text: "Are there any of these?",
          items: ["A rash", "Changes in bowel habits", "Burning, swelling or bleeding from the bottom (rectum)"],
          stop: "refer",
        },
      ],
    },
    {
      id: "pinworm-more",
      title: "A few more questions",
      body: "Answer Yes or No to each question.",
      questions: [
        {
          id: "pinworm-recent-treatment",
          text: "Was a pinworm treatment finished in the last 2 weeks, and are there still symptoms?",
          stop: "refer",
        },
        {
          id: "pinworm-sti",
          text: "Could the itching be from a sexually transmitted infection (for example sex without a condom, or a new or several partners)?",
          stop: "refer",
        },
        {
          id: "pinworm-skin-history",
          text: "Has there been a skin condition in that area before that caused similar itching?",
          stop: "refer",
        },
        {
          id: "pinworm-medicine",
          text: "Is a medicine or product being used that can cause itching around the bottom, such as colchicine, chemotherapy, a numbing cream, peppermint oil, quinidine, or tetracycline?",
          stop: "refer",
        },
      ],
    },
  ],
};

const UTI: ConditionScreening = {
  source: "Pharmacist Assessment – Acute Uncomplicated Cystitis, August 15, 2024",
  minAge: 16,
  pregnancyStop: true,
  cards: [
    {
      id: "uti-red-flags",
      title: "Your symptoms",
      body: "Answer Yes if you have any one of these.",
      questions: [
        {
          id: "uti-red-flags",
          text: "Do you have any of these?",
          items: [
            "Fever or chills",
            "Pain in your side or back",
            "Nausea or vomiting",
            "Feeling very unwell",
            "Vaginal discharge or itching",
            "Pain during sex",
            "A lot of blood in your urine",
            "Symptoms that have lasted more than 2 weeks",
          ],
          stop: "refer",
        },
      ],
    },
    {
      id: "uti-health",
      title: "Your health",
      body: "Answer Yes if you have any one of these.",
      questions: [
        {
          id: "uti-conditions",
          text: "Do you have any of these?",
          items: [
            "A urinary catheter, a blockage, a bladder that doesn't work normally, kidney stones, or recent urinary tract surgery or a procedure (including gender-affirming surgery other than a hysterectomy)",
            "Kidney disease or reduced kidney function",
            "A weakened immune system, or diabetes that is not well controlled",
            "A spinal cord injury",
            "Interstitial cystitis",
            "You live in a long-term care home",
          ],
          stop: "refer",
        },
      ],
    },
    {
      id: "uti-more",
      title: "A few more questions",
      body: "Answer Yes or No to each question.",
      questions: [
        {
          id: "uti-male-at-birth",
          text: "Were you assigned male at birth?",
          stop: "refer",
        },
        {
          id: "uti-first-ever",
          text: "Is this your first bladder infection ever (you've never been diagnosed with one before)?",
          stop: "refer",
        },
        {
          id: "uti-last-month",
          text: "Did you have a bladder infection within the last month?",
          stop: "refer",
        },
        {
          id: "uti-recurrent",
          text: "Have you had 2 or more bladder infections in 6 months (or 3 or more in a year), and do you take a diabetes medicine such as empagliflozin, dapagliflozin or canagliflozin, or want medicine to prevent them?",
          stop: "refer",
        },
        {
          id: "uti-medicine",
          text: "Do you take a medicine that can cause bladder symptoms: cyclophosphamide, allopurinol, danazol, or tiaprofenic acid?",
          stop: "refer",
        },
        {
          id: "uti-newborn",
          text: "Are you breast/chestfeeding a baby younger than 1 month old?",
          stop: "refer",
        },
      ],
    },
  ],
};

const WARTS: ConditionScreening = {
  source: "Cutaneous Warts (Common, Plantar, and Flat Warts) – Pharmacist Assessment Record, July 2026",
  cards: [
    {
      id: "wart-red-flags",
      title: "First, a safety check",
      body: "Answer Yes if you have any one of these.",
      questions: [
        {
          id: "wart-red-flags",
          text: "Do you have any of these?",
          items: [
            "Warts on your face or genitals",
            "Warts that itch, burn, bleed, or hurt most of the time",
            "Several warts, warts joining into one large patch, or warts multiplying quickly",
          ],
          stop: "refer",
        },
      ],
    },
    {
      id: "wart-health",
      title: "Your health",
      body: "Answer Yes if you have any one of these.",
      questions: [
        {
          id: "wart-conditions",
          text: "Do you have any of these?",
          items: [
            "Diabetes",
            "Nerve damage, poor blood flow, or less feeling in your feet",
            "A weakened immune system, from an illness or from medicines",
            "A condition that makes it hard to check or treat the wart yourself, such as limited mobility",
          ],
          stop: "refer",
        },
      ],
    },
    {
      id: "wart-other",
      title: "Could it be something else?",
      body: "Answer Yes if your spot looks like any one of these.",
      questions: [
        {
          id: "wart-differential",
          text: "Does your spot look like any of these?",
          items: [
            "Small, smooth, dome-shaped bumps with a tiny dip in the centre",
            "A greasy, \"stuck-on\" looking brown or tan spot",
            "A soft, skin-coloured growth that hangs from the skin",
            "A spot that is growing unusually, changing colour, bleeding without an injury, or turning into an open sore",
          ],
          stop: "refer",
        },
      ],
    },
    {
      id: "wart-more",
      title: "One more question",
      body: "Answer Yes or No.",
      questions: [
        {
          id: "wart-treatment-failure",
          text: "Have you treated this wart for about 12 weeks without it going away?",
          stop: "refer",
        },
      ],
    },
  ],
};

const YEAST_INFECTION: ConditionScreening = {
  source: "Pharmacist Assessment – Uncomplicated Vulvovaginal Candidiasis (VVC), June 18, 2025",
  minAge: 12,
  pregnancyStop: true,
  cards: [
    {
      id: "yeast-red-flags",
      title: "Your symptoms",
      body: "Answer Yes if you have any one of these.",
      questions: [
        {
          id: "yeast-red-flags",
          text: "Do you have any of these?",
          items: [
            "Fever",
            "Pain in your pelvis or lower belly",
            "Yellow, green or grey discharge, or discharge that smells bad",
            "Severe symptoms: widespread redness or swelling, or scratches or cracks in the skin",
          ],
          stop: "refer",
        },
      ],
    },
    {
      id: "yeast-other",
      title: "Could it be something else?",
      body: "Answer Yes if you have any one of these.",
      questions: [
        {
          id: "yeast-differential",
          text: "Do you have any of these?",
          items: [
            "Thin, whitened, fragile-looking skin on the vulva",
            "Purple, itchy, flat bumps, or white lacy patches in the genital area",
            "Spotting or bleeding, vaginal dryness, or peeing more often",
            "Irritation that started after a new soap, wash or vaginal product",
            "A tampon or condom that may be stuck inside",
          ],
          stop: "refer",
        },
      ],
    },
    {
      id: "yeast-more",
      title: "A few more questions",
      body: "Answer Yes or No to each question.",
      questions: [
        {
          id: "yeast-recent",
          text: "Did you have a yeast infection within the last 8 weeks?",
          stop: "refer",
        },
        {
          id: "yeast-recurrent",
          text: "Have you had more than 3 yeast infections in the last year?",
          stop: "refer",
        },
        {
          id: "yeast-other-organism",
          text: "Were you ever told a yeast infection was caused by a different type of yeast than the usual one (Candida albicans)?",
          stop: "refer",
        },
        {
          id: "yeast-treatment-failure",
          text: "Have you already treated this infection without it clearing?",
          stop: "refer",
        },
        {
          id: "yeast-sti",
          text: "Could this be a sexually transmitted infection (for example sex without a condom, or a new or several partners)?",
          stop: "refer",
        },
        {
          id: "yeast-high-risk",
          text: "Do you have a weakened immune system, or diabetes that is not well controlled?",
          stop: "refer",
        },
        {
          id: "yeast-before-periods",
          text: "Did these symptoms start before you ever had a period?",
          stop: "refer",
        },
      ],
    },
  ],
};

/** Each condition's questions, from its pharmacist assessment form. */
export const MINOR_AILMENT_SCREENING: Partial<Record<MinorAilmentId, ConditionScreening>> = {
  acne: ACNE,
  "allergic-rhinitis": ALLERGIC_RHINITIS,
  "calluses-corns": CALLUSES_CORNS,
  "canker-sores": CANKER_SORES,
  "cold-sores": COLD_SORES,
  conjunctivitis: CONJUNCTIVITIS,
  dandruff: DANDRUFF,
  dermatitis: DERMATITIS,
  "diaper-dermatitis": DIAPER_DERMATITIS,
  "dry-eye": DRY_EYE,
  dysmenorrhea: DYSMENORRHEA,
  gerd: GERD,
  "head-lice": HEAD_LICE,
  hemorrhoids: HEMORRHOIDS,
  impetigo: IMPETIGO,
  "insect-bites": INSECT_BITES,
  "jock-itch": JOCK_ITCH,
  "mild-headache": HEADACHE,
  "sprains-strains": SPRAINS_STRAINS,
  "nasal-congestion": NASAL_CONGESTION,
  "nausea-pregnancy": NAUSEA_PREGNANCY,
  "oral-thrush": ORAL_THRUSH,
  ringworm: RINGWORM,
  "tick-bites": TICK_BITES,
  pinworms: PINWORMS,
  uti: UTI,
  warts: WARTS,
  "yeast-infection": YEAST_INFECTION,
};

/** The cards this patient sees, given the answers so far. */
export function visibleCards(screening: ConditionScreening, answers: Readonly<Record<string, "yes" | "no">>): ScreeningCard[] {
  return screening.cards.filter((card) => !card.showIf || answers[card.showIf.questionId] === card.showIf.answer);
}

export function screeningFor(conditionId: MinorAilmentId | null): ConditionScreening | null {
  return conditionId ? (MINOR_AILMENT_SCREENING[conditionId] ?? null) : null;
}

export function screeningQuestion(conditionId: MinorAilmentId | null, questionId: string): ScreeningQuestion | null {
  for (const card of screeningFor(conditionId)?.cards ?? []) {
    const question = card.questions.find((item) => item.id === questionId);
    if (question) return question;
  }
  return null;
}

/** Whole months on `today` (both ISO dates). */
export function ageInMonths(dateOfBirth: string, today: string): number | null {
  const birth = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateOfBirth);
  const now = /^(\d{4})-(\d{2})-(\d{2})$/.exec(today);
  if (!birth || !now) return null;
  let months = (Number(now[1]) - Number(birth[1])) * 12 + (Number(now[2]) - Number(birth[2]));
  if (Number(now[3]) < Number(birth[3])) months -= 1;
  return months;
}

/** Whole years on `today` (both ISO dates). */
export function ageOn(dateOfBirth: string, today: string): number | null {
  const birth = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateOfBirth);
  const now = /^(\d{4})-(\d{2})-(\d{2})$/.exec(today);
  if (!birth || !now) return null;
  let age = Number(now[1]) - Number(birth[1]);
  if (now[2] + now[3] < birth[2] + birth[3]) age -= 1;
  return age;
}
