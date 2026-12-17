import { GoogleGenAI } from '@google/genai';
import type { StudioLanguage } from '../src/types/studio';

const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

export interface LocalizedText {
  'en-US': string;
  'hi-IN': string;
  'bn-IN': string;
}

export interface AnatomyModuleSpec {
  id: string;
  category:
    | 'male-anatomy'
    | 'female-anatomy'
    | 'male-reproductive'
    | 'female-reproductive'
    | 'fertilization'
    | 'menstrual-cycle'
    | 'pregnancy-fetal';
  title: LocalizedText;
  summary: LocalizedText;
  keyStructures: {
    name: LocalizedText;
    functionDesc: LocalizedText;
    regionId: string;
  }[];
  narrationScript: LocalizedText;
  recommendedVideoPrompt: string;
  recommendedImagePrompt: string;
}

export const ANATOMY_CURRICULUM: AnatomyModuleSpec[] = [
  {
    id: 'adult-male-system',
    category: 'male-anatomy',
    title: {
      'en-US': 'Adult Male Anatomical Systems',
      'hi-IN': 'वयस्क पुरुष शरीर रचना प्रणाली',
      'bn-IN': 'প্রাপ্তবয়স্ক পুরুষ শারীরস্থান ব্যবস্থা',
    },
    summary: {
      'en-US':
        'Comprehensive layered biology guide covering skeletal support, pectoral and abdominal musculature, cardiovascular circulation, and peripheral nervous pathways in the adult male human body.',
      'hi-IN':
        'वयस्क पुरुष शरीर में कंकाल तंत्र, मांसपेशी प्रणाली, हृदय-रक्त परिसंचरण और तंत्रिका मार्गों का वैज्ञानिक चिकित्सा अध्ययन।',
      'bn-IN':
        'প্রাপ্তবয়স্ক পুরুষ দেহের কঙ্কালতন্ত্র, পেশীতন্ত্র, হৃদ-রক্তসংবহন এবং স্নায়ুতন্ত্রের স্তরভিত্তিক বিজ্ঞানসম্মত পরিচিতি।',
    },
    keyStructures: [
      {
        regionId: 'cranium-nervous',
        name: {
          'en-US': 'Central Nervous & Cranial System',
          'hi-IN': 'केंद्रीय तंत्रिका और कपाल तंत्र',
          'bn-IN': 'কেন্দ্রীয় স্নায়ুতন্ত্র ও করোটি',
        },
        functionDesc: {
          'en-US': 'Brain, spinal cord, and motor nerve trunks coordinating movement and endocrine signaling.',
          'hi-IN': 'मस्तिष्क और मेरुरज्जु जो शारीरिक गति और हार्मोनल संकेतों को नियंत्रित करते हैं।',
          'bn-IN': 'মস্তিষ্ক ও সুষুম্নাকাণ্ড যা দেহের সঞ্চালন ও হরমোনাল সংকেত নিয়ন্ত্রণ করে।',
        },
      },
      {
        regionId: 'thorax-cardio',
        name: {
          'en-US': 'Thoracic Cage & Cardiovascular Core',
          'hi-IN': 'वक्ष पिंजर और हृदय परिसंचरण',
          'bn-IN': 'বক্ষপিঞ্জর ও হৃদসংবহন তন্ত্র',
        },
        functionDesc: {
          'en-US': 'Heart chambers, aorta, and pulmonary lobes delivering oxygenated blood to skeletal tissue.',
          'hi-IN': 'हृदय और फेफड़े जो पूरे शरीर में ऑक्सीजन युक्त रक्त पहुंचाते हैं।',
          'bn-IN': 'হৃৎপিণ্ড ও ফুসফুস যা সারা দেহে অক্সিজেনসমৃদ্ধ রক্ত সরবরাহ করে।',
        },
      },
      {
        regionId: 'muscular-frame',
        name: {
          'en-US': 'Musculoskeletal Framework',
          'hi-IN': 'मांसपेशी और कंकाल ढांचा',
          'bn-IN': 'পেশী ও অস্থিকাঠামো',
        },
        functionDesc: {
          'en-US': 'Broad clavicle alignment, striated abdominal wall, pelvic girdle, and femur weight-bearing mechanics.',
          'hi-IN': 'कंधे की हड्डी, पेट की मांसपेशियां, श्रोणि और पैरों का यांत्रिक संतुलन।',
          'bn-IN': 'ক্ল্যাভিকল, উদরীয় পেশী, পেলভিক গার্ডল ও ভারবহনকারী অস্থিসন্ধি।',
        },
      },
    ],
    narrationScript: {
      'en-US':
        'This educational medical model illustrates the adult male musculoskeletal and circulatory systems, showing how the rib cage protects the heart and lungs while the nervous system coordinates voluntary movement.',
      'hi-IN':
        'यह शैक्षणिक चिकित्सा मॉडल वयस्क पुरुष कंकाल और परिसंचरण प्रणाली को दर्शाता है, जिसमें पसलियां हृदय और फेफड़ों की रक्षा करती हैं।',
      'bn-IN':
        'এই শিক্ষামূলক মেডিকেল মডেলটি প্রাপ্তবয়স্ক পুরুষের অস্থি, পেশী ও রক্তসংবহন তন্ত্র প্রদর্শন করে, যেখানে বক্ষপিঞ্জর হৃৎপিণ্ড ও ফুসফুসকে সুরক্ষা দেয়।',
    },
    recommendedVideoPrompt:
      '3D scientific medical anatomy animation showing adult male musculoskeletal and circulatory layers rotating smoothly in neutral laboratory lighting.',
    recommendedImagePrompt:
      'Scientifically accurate medical textbook illustration of adult male layered anatomy showing skeletal frame and musculature on clean white clinical background.',
  },
  {
    id: 'adult-female-system',
    category: 'female-anatomy',
    title: {
      'en-US': 'Adult Female Anatomical Systems',
      'hi-IN': 'वयस्क महिला शरीर रचना प्रणाली',
      'bn-IN': 'প্রাপ্তবয়স্ক মহিলা শারীরস্থান ব্যবস্থা',
    },
    summary: {
      'en-US':
        'Educational biology breakdown of adult female skeletal pelvic adaptations, endocrine feedback loops, thoracic anatomy, and cardiovascular health.',
      'hi-IN':
        'वयस्क महिला श्रोणि संरचना, अंतःस्रावी हार्मोन तंत्र, वक्ष और परिसंचरण प्रणाली का वैज्ञानिक अध्ययन।',
      'bn-IN':
        'প্রাপ্তবয়স্ক মহিলার পেলভিক অস্থিগঠন, এন্ডোক্রাইন হরমোন চক্র এবং হৃদসংবহন তন্ত্রের বৈজ্ঞানিক বিবরণ।',
    },
    keyStructures: [
      {
        regionId: 'endocrine-axis',
        name: {
          'en-US': 'Hypothalamic–Pituitary Endocrine Axis',
          'hi-IN': 'हाइपोथैलेमिक-पिट्यूटरी हार्मोन अक्ष',
          'bn-IN': 'হাইপোথ্যালামিক-পিটুইটারি হরমোন অক্ষ',
        },
        functionDesc: {
          'en-US': 'Regulates thyroid metabolism, bone density maintenance, and cyclical reproductive hormones.',
          'hi-IN': 'चयापचय, हड्डियों की मजबूती और प्रजनन हार्मोन चक्र को नियंत्रित करता है।',
          'bn-IN': 'বিপাক, অস্থির ঘনত্ব এবং মাসিক প্রজনন হরমোন চক্র নিয়ন্ত্রণ করে।',
        },
      },
      {
        regionId: 'pelvic-girdle',
        name: {
          'en-US': 'Female Pelvic Architecture',
          'hi-IN': 'महिला श्रोणि संरचना',
          'bn-IN': 'মহিলা পেলভিক অস্থিকাঠামো',
        },
        functionDesc: {
          'en-US': 'Wider pelvic inlet and subpubic angle structurally adapted for pregnancy support and childbirth.',
          'hi-IN': 'गर्भावस्था और प्रसव के लिए अनुकूलित चौड़ा श्रोणि कोण और अस्थि संरचना।',
          'bn-IN': 'গর্ভাবস্থা ধারণ ও প্রসবের জন্য বিশেষভাবে অভিযোজিত প্রশস্ত পেলভিক আর্চ।',
        },
      },
      {
        regionId: 'thorax-mammary',
        name: {
          'en-US': 'Thoracic & Lactation Anatomy',
          'hi-IN': 'वक्ष और स्तन ग्रंथि शरीर रचना',
          'bn-IN': 'বক্ষ ও দুগ্ধগ্রন্থি শারীরস্থান',
        },
        functionDesc: {
          'en-US': 'Glandular alveoli, lactiferous ducts, and pectoral fascia supporting post-natal infant nutrition.',
          'hi-IN': 'शिशु पोषण के लिए स्तन ग्रंथियां, दुग्ध नलिकाएं और सहायक ऊतक।',
          'bn-IN': 'নবজাতকের পুষ্টির জন্য অ্যালভিওলি, দুগ্ধনালী ও সহায়ক বক্ষীয় কলা।',
        },
      },
    ],
    narrationScript: {
      'en-US':
        'This clinical biology overview highlights the adult female endocrine regulation, wider pelvic inlet geometry, and integrated thoracic and vascular anatomy.',
      'hi-IN':
        'यह चिकित्सा जीवविज्ञान अध्ययन वयस्क महिला हार्मोन संतुलन और श्रोणि शरीर रचना को स्पष्ट करता है।',
      'bn-IN':
        'এই মেডিকেল বায়োলজি মডিউলটি প্রাপ্তবয়স্ক মহিলার এন্ডোক্রাইন হরমোন ও পেলভিক অস্থিকাঠামো তুলে ধরে।',
    },
    recommendedVideoPrompt:
      'Clean 3D medical textbook animation of adult female skeletal pelvic architecture and circulatory vessels in bright clinical studio lighting.',
    recommendedImagePrompt:
      'Medical biology textbook cross-section anatomical illustration of adult female skeletal and endocrine systems, clean white educational background.',
  },
  {
    id: 'male-reproductive',
    category: 'male-reproductive',
    title: {
      'en-US': 'Male Reproductive Anatomy & Spermatogenesis',
      'hi-IN': 'पुरुष प्रजनन प्रणाली और शुक्राणुजनन',
      'bn-IN': 'পুরুষ প্রজনন তন্ত্র ও শুক্রাণু উৎপাদন',
    },
    summary: {
      'en-US':
        'Sagittal medical study of the testes, seminiferous tubules, epididymis, vas deferens, seminal vesicles, prostate gland, and urethral tract.',
      'hi-IN':
        'वृषण, अधिवृषण, शुक्रवाहिनी, शुक्राशय और प्रोस्टेट ग्रंथि का वैज्ञानिक चिकित्सा आरेख।',
      'bn-IN':
        'শুক্রাশয়, এপিডিডাইমিস, ভাস ডিফারেন্স, সেমিনাল ভেসিকল ও প্রোস্টেট গ্রন্থির বিজ্ঞানসম্মত মেডিকেল চিত্র।',
    },
    keyStructures: [
      {
        regionId: 'testes-tubules',
        name: {
          'en-US': 'Testes & Seminiferous Tubules',
          'hi-IN': 'वृषण और शुक्रजनन नलिकाएं',
          'bn-IN': 'শুক্রাশয় ও সেমিনিফেরাস নালিকা',
        },
        functionDesc: {
          'en-US': 'Site of testosterone synthesis (Leydig cells) and meiotic sperm production regulated at ~35°C.',
          'hi-IN': 'टेस्टोस्टेरोन हार्मोन और अर्धसूत्री विभाजन द्वारा शुक्राणु निर्माण का प्रमुख स्थान।',
          'bn-IN': 'টেস্টোস্টেরন ক্ষরণ ও মিয়োসিস প্রক্রিয়ায় শুক্রাণু তৈরির প্রধান কেন্দ্র।',
        },
      },
      {
        regionId: 'epididymis-vas',
        name: {
          'en-US': 'Epididymis & Vas Deferens',
          'hi-IN': 'अधिवृषण और शुक्रवाहिनी',
          'bn-IN': 'এপিডিডাইমিস ও ভাস ডিফারেন্স',
        },
        functionDesc: {
          'en-US': 'Coiled maturation duct where spermatozoa gain motility before transport along muscular ducts.',
          'hi-IN': 'वह नलिका जहां शुक्राणु परिपक्व होकर गतिशीलता प्राप्त करते हैं।',
          'bn-IN': 'যেখানে শুক্রাণু সঞ্চিত থেকে সচলতা ও পরিপক্কতা অর্জন করে।',
        },
      },
      {
        regionId: 'accessory-glands',
        name: {
          'en-US': 'Seminal Vesicles & Prostate Gland',
          'hi-IN': 'शुक्राशय और प्रोस्टेट ग्रंथि',
          'bn-IN': 'সেমিনাল ভেসিকল ও প্রোস্টেট গ্রন্থি',
        },
        functionDesc: {
          'en-US': 'Secrete fructose-rich alkaline fluid nourishing spermatozoa and balancing urinary-tract pH.',
          'hi-IN': 'शुक्राणुओं को ऊर्जा और क्षारीय सुरक्षा प्रदान करने वाले पोषक द्रव का स्राव।',
          'bn-IN': 'ফ্রুক্টোজসমৃদ্ধ ক্ষারীয় তরল নিঃসরণ করে যা শুক্রাণুর পুষ্টি ও সুরক্ষা দেয়।',
        },
      },
    ],
    narrationScript: {
      'en-US':
        'Inside the seminiferous tubules of the testes, spermatogenesis produces haploid gametes. Mature spermatozoa travel through the epididymis and vas deferens, receiving nutrient fluids from the seminal vesicles and prostate.',
      'hi-IN':
        'वृषण की शुक्रजनन नलिकाओं में शुक्राणु बनते हैं, जो अधिवृषण में परिपक्व होकर शुक्रवाहिनी से आगे बढ़ते हैं।',
      'bn-IN':
        'শুক্রাশয়ের সেমিনিফেরাস নালিকায় শুক্রাণু উৎপন্ন হয়ে এপিডিডাইমিসে পরিপক্ক হয় এবং প্রোস্টেট ও সেমিনাল ভেসিকলের তরলের সাথে মিশ্রিত হয়।',
    },
    recommendedVideoPrompt:
      'Educational biology 3D animation tracing male reproductive sagittal anatomy, testes, epididymis, vas deferens, and cellular spermatogenesis with labels.',
    recommendedImagePrompt:
      'Scientifically accurate medical textbook sagittal anatomical diagram of the adult male reproductive system with labeled structures, clinical white background.',
  },
  {
    id: 'female-reproductive',
    category: 'female-reproductive',
    title: {
      'en-US': 'Female Reproductive Anatomy & Oogenesis',
      'hi-IN': 'महिला प्रजनन प्रणाली और अंडजनन',
      'bn-IN': 'মহিলা প্রজনন তন্ত্র ও ডিম্বাণু উৎপাদন',
    },
    summary: {
      'en-US':
        'Coronal and sagittal textbook anatomy detailing ovaries, ovarian follicles, fallopian tubes (infundibulum & ampulla), endometrium, myometrium, cervix, and vaginal canal.',
      'hi-IN':
        'अंडाशय, डिंबवाहिनी नली, गर्भाशय, एंडोमेट्रियम और गर्भाशय ग्रीवा का वैज्ञानिक जीवविज्ञान अध्ययन।',
      'bn-IN':
        'ডিম্বাশয়, ফ্যালোপিয়ান টিউব, জরায়ু, এন্ডোমেট্রিয়াম ও সার্ভিক্সের বিজ্ঞানসম্মত মেডিকেল অধ্যায়।',
    },
    keyStructures: [
      {
        regionId: 'ovaries-follicles',
        name: {
          'en-US': 'Ovaries & Graafian Follicles',
          'hi-IN': 'अंडाशय और ग्रैफियन पुटक',
          'bn-IN': 'ডিম্বাশয় ও গ্রাফিয়ান ফলিকল',
        },
        functionDesc: {
          'en-US': 'Produce mature ova (oocytes) alongside estrogen and progesterone endocrine hormones.',
          'hi-IN': 'परिपक्व अंडाणु तथा एस्ट्रोजन और प्रोजेस्टेरोन हार्मोन का निर्माण।',
          'bn-IN': 'পরিপক্ক ডিম্বাণু এবং ইস্ট্রোজেন ও প্রোজেস্টেরন হরমোন উৎপাদন করে।',
        },
      },
      {
        regionId: 'fallopian-tubes',
        name: {
          'en-US': 'Fallopian Tubes (Oviducts)',
          'hi-IN': 'डिंबवाहिनी नलिकाएं (फैलोपियन ट्यूब)',
          'bn-IN': 'ফ্যালোপিয়ান টিউব (ডিম্বনালী)',
        },
        functionDesc: {
          'en-US': 'Ciliated epithelial ducts where fimbriae sweep the ovulated oocyte toward the ampulla—the primary site of fertilization.',
          'hi-IN': 'झालरदार सिरे से अंडाणु को ग्रहण करने वाली नली, जिसके एम्पुला भाग में निषेचन होता है।',
          'bn-IN': 'সিলিয়াযুক্ত নালী যা ডিম্বাণু গ্রহণ করে এবং এর অ্যাম্পুলা অংশে নিষেক সম্পন্ন হয়।',
        },
      },
      {
        regionId: 'uterus-cervix',
        name: {
          'en-US': 'Uterus (Endometrium & Myometrium) & Cervix',
          'hi-IN': 'गर्भाशय और गर्भाशय ग्रीवा',
          'bn-IN': 'জরায়ু (এন্ডোমেট্রিয়াম) ও সার্ভিক্স',
        },
        functionDesc: {
          'en-US': 'Muscular hollow organ lined by vascular endometrium prepared monthly for embryonic implantation and gestation.',
          'hi-IN': 'भ्रूण के रोपण और गर्भधारण के दौरान भ्रूण के विकास को सहारा देने वाला मांसपेशीय अंग।',
          'bn-IN': 'ভ্রূণ রোপণ ও গর্ভাবস্থায় শিশুর বিকাশকে ধারণকারী পেশীবহুল অঙ্গ।',
        },
      },
    ],
    narrationScript: {
      'en-US':
        'The female reproductive system includes bilateral ovaries that release oocytes into the ciliated fallopian tubes, leading to the muscular uterus lined with a vascular endometrium.',
      'hi-IN':
        'महिला प्रजनन प्रणाली में दोनों अंडाशय हर महीने अंडाणु मुक्त करते हैं, जो फैलोपियन ट्यूब से होकर गर्भाशय तक पहुंचता है।',
      'bn-IN':
        'মহিলা প্রজনন তন্ত্রে দুটি ডিম্বাশয় থেকে ডিম্বাণু ফ্যালোপিয়ান টিউবের মাধ্যমে জরায়ুতে পৌঁছায়।',
    },
    recommendedVideoPrompt:
      'Clean 3D educational medical animation showing coronal cross-section of ovaries, ovulation into fallopian tube fimbriae, and uterine layers.',
    recommendedImagePrompt:
      'Scientifically accurate biology textbook coronal anatomical illustration of the adult female reproductive system showing ovaries, fallopian tubes, uterus, and cervix.',
  },
];

export interface FertilizationStage {
  step: number;
  dayLabel: string;
  title: LocalizedText;
  description: LocalizedText;
}

export const FERTILIZATION_STAGES: FertilizationStage[] = [
  {
    step: 1,
    dayLabel: 'Hour 0',
    title: {
      'en-US': 'Ovulation & Gamete Encounter',
      'hi-IN': 'अंडोत्सर्ग और युग्मक मिलन',
      'bn-IN': 'ডিম্বস্ফোটন ও গ্যামেটের মিলন',
    },
    description: {
      'en-US': 'A secondary oocyte sweeps into the ampulla of the fallopian tube where capacitated spermatozoa reach the zona pellucida.',
      'hi-IN': 'अंडाणु फैलोपियन ट्यूब के एम्पुला में पहुंचता है जहां शुक्राणु जोना पेलुसिडा तक पहुंचते हैं।',
      'bn-IN': 'ডিম্বাণু ফ্যালোপিয়ান টিউবের অ্যাম্পুলায় অবস্থান করে এবং সচল শুক্রাণু জোনা পেলুসিডায় পৌঁছায়।',
    },
  },
  {
    step: 2,
    dayLabel: 'Hour 1–12',
    title: {
      'en-US': 'Acrosomal Reaction & Zygote Formation',
      'hi-IN': 'एक्रोसोमल अभिक्रिया और युग्मनज निर्माण',
      'bn-IN': 'অ্যাক্রোসোমাল বিক্রিয়া ও জাইগোট গঠন',
    },
    description: {
      'en-US': 'One spermatozoon fuses with the oocyte membrane; cortical granules harden the zona pellucida (blocking polyspermy), forming a diploid 46-chromosome zygote.',
      'hi-IN': 'एक शुक्राणु अंडाणु झिल्ली से जुड़ता है, अतिरिक्त शुक्राणुओं को रोकता है और 46 गुणसूत्रों वाला द्विगुणित युग्मनज बनता है।',
      'bn-IN': 'একটি শুক্রাণুর নিউক্লিয়াস ডিম্বাণুর সাথে মিলিত হয়ে ৪৬টি ক্রোমোজোমযুক্ত ডিপ্লয়েড জাইগোট তৈরি করে।',
    },
  },
  {
    step: 3,
    dayLabel: 'Day 2–4',
    title: {
      'en-US': 'Mitotic Cleavage & Morula',
      'hi-IN': 'समसूत्री विभाजन और मोरूला अवस्था',
      'bn-IN': 'মাইটোটিক ক্লিভেজ ও মরুলা দশা',
    },
    description: {
      'en-US': 'Rapid mitotic divisions form 2, 4, 8, and 16-cell morula clusters as cilia move the embryo toward the uterine cavity.',
      'hi-IN': 'तेज कोशिका विभाजन से 16 कोशिकाओं का मोरूला बनता है और गर्भाशय की ओर बढ़ता है।',
      'bn-IN': 'দ্রুত বিভাজনের ফলে ১৬ কোষবিশিষ্ট মরুলা তৈরি হয়ে জরায়ুর দিকে অগ্রসর হয়।',
    },
  },
  {
    step: 4,
    dayLabel: 'Day 5–8',
    title: {
      'en-US': 'Blastocyst & Endometrial Implantation',
      'hi-IN': 'ब्लास्टोसिस्ट और गर्भाशय रोपण',
      'bn-IN': 'ব্লাস্টোসিস্ট ও জরায়ু রোপণ',
    },
    description: {
      'en-US': 'The hollow blastocyst differentiates into inner cell mass (embryoblast) and outer trophoblast, attaching securely into the receptive endometrium.',
      'hi-IN': 'ब्लास्टोसिस्ट गर्भाशय की अंतःस्तर (एंडोमेट्रियम) में रोपित होकर प्लेसेंटा विकास प्रारंभ करता है।',
      'bn-IN': 'ব্লাস্টোসিস্ট জরায়ুর এন্ডোমেট্রিয়াম স্তরে রোপিত হয়ে প্লাসেন্টা গঠনের সূচনা করে।',
    },
  },
];

export interface PregnancyMilestone {
  week: number;
  trimester: 1 | 2 | 3;
  lengthMm: number;
  sizeComparison: string;
  title: LocalizedText;
  developmentNotes: LocalizedText;
}

export const PREGNANCY_MILESTONES: PregnancyMilestone[] = [
  {
    week: 4,
    trimester: 1,
    lengthMm: 2,
    sizeComparison: 'Poppy seed (2 mm)',
    title: {
      'en-US': 'Week 4: Implantation & Trilaminar Disc',
      'hi-IN': 'सप्ताह 4: रोपण और तीन जनन स्तर',
      'bn-IN': 'সপ্তাহ ৪: ভ্রূণ রোপণ ও ত্রিস্তরীয় ডিস্ক',
    },
    developmentNotes: {
      'en-US': 'Ectoderm, mesoderm, and endoderm germ layers differentiate alongside early yolk sac and chorionic villi.',
      'hi-IN': 'एक्टोडर्म, मेसोडर्म और एंडोडर्म तीन प्रारंभिक ऊतक परतें बनती हैं।',
      'bn-IN': 'এক্টোডার্ম, মেসোডার্ম ও এন্ডোডার্ম স্তর এবং প্রারম্ভিক প্লাসেন্টাল ভিলাই গঠিত হয়।',
    },
  },
  {
    week: 8,
    trimester: 1,
    lengthMm: 16,
    sizeComparison: 'Raspberry (1.6 cm)',
    title: {
      'en-US': 'Week 8: Neural Tube, Heart & Limb Buds',
      'hi-IN': 'सप्ताह 8: हृदय धड़कन और अंग कलिकाएं',
      'bn-IN': 'সপ্তাহ ৮: হৃৎস্পন্দন ও অঙ্গ-মুকুল',
    },
    developmentNotes: {
      'en-US': 'Four-chamber cardiac activity pulses rhythmically; retinal pigment, neural vesicles, and webbed limb digits emerge.',
      'hi-IN': 'हृदय की चार-कक्षीय धड़कन शुरू होती है और हाथ-पैर की उंगलियों की कलिकाएं बनती हैं।',
      'bn-IN': 'চার-প্রকোষ্ঠ হৃৎপিণ্ডের স্পন্দন শুরু হয় এবং হাত-পায়ের প্রাথমিক আঙুল গঠিত হয়।',
    },
  },
  {
    week: 12,
    trimester: 1,
    lengthMm: 54,
    sizeComparison: 'Lime (5.4 cm)',
    title: {
      'en-US': 'Week 12: Organogenesis & Placental Exchange',
      'hi-IN': 'सप्ताह 12: प्रमुख अंग निर्माण और प्लेसेंटा',
      'bn-IN': 'সপ্তাহ ১২: অঙ্গ গঠন সম্পন্ন ও প্লাসেন্টা সক্রিয়',
    },
    developmentNotes: {
      'en-US': 'Kidneys begin filtrate formation, ossification centers harden bone, and the placenta assumes full nutrient/oxygen transfer.',
      'hi-IN': 'गुर्दे कार्य शुरू करते हैं, हड्डियों का कैल्सीकरण शुरू होता है और प्लेसेंटा पोषण संभालता है।',
      'bn-IN': 'অস্থি শক্ত হতে শুরু করে, কিডনি সক্রিয় হয় এবং প্লাসেন্টা সম্পূর্ণ পুষ্টি ও অক্সিজেন সরবরাহ করে।',
    },
  },
  {
    week: 20,
    trimester: 2,
    lengthMm: 164,
    sizeComparison: 'Banana (~16.4 cm CRL)',
    title: {
      'en-US': 'Week 20: Mid-Gestation Motor Reflexes & Cochlea',
      'hi-IN': 'सप्ताह 20: भ्रूण गति और श्रवण विकास',
      'bn-IN': 'সপ্তাহ ২০: ভ্রূণের নড়াচড়া ও শ্রবণ ইন্দ্রিয়',
    },
    developmentNotes: {
      'en-US': 'Protective vernix caseosa coats developing epidermis; auditory cochlea detects muffled maternal heartbeat and voice.',
      'hi-IN': 'त्वचा पर वर्निक्स परत बनती है और आंतरिक कान ध्वनि तरंगों के प्रति संवेदनशील होता है।',
      'bn-IN': 'ত্বকে সুরক্ষামূলক ভার্নিক্স স্তর জমে এবং ভ্রূণ মায়ের কণ্ঠস্বর ও হৃদস্পন্দনের কম্পন অনুভব করে।',
    },
  },
  {
    week: 28,
    trimester: 3,
    lengthMm: 376,
    sizeComparison: 'Eggplant (~37.6 cm total)',
    title: {
      'en-US': 'Week 28: Surfactant Synthesis & Brain Folding',
      'hi-IN': 'सप्ताह 28: फेफड़ों का सर्फेक्टेंट और मस्तिष्क मोड़',
      'bn-IN': 'সপ্তাহ ২৮: ফুসফুসের সারফ্যাক্ট্যান্ট ও মস্তিষ্কের ভাঁজ',
    },
    developmentNotes: {
      'en-US': 'Cerebral cortex sulci/gyri expand neural connectivity; alveolar pneumocytes produce pulmonary surfactant and eyelids open.',
      'hi-IN': 'फेफड़ों में सर्फेक्टेंट बनने लगता है, पलकें खुलती हैं और मस्तिष्क का सतही क्षेत्र तेजी से बढ़ता है।',
      'bn-IN': 'মস্তিষ্কের কর্টেক্স ভাঁজ হতে থাকে, চোখের পাতা খোলে এবং ফুসফুসে সারফ্যাক্ট্যান্ট তৈরি হয়।',
    },
  },
  {
    week: 38,
    trimester: 3,
    lengthMm: 500,
    sizeComparison: 'Full-term (~50 cm, ~3.2 kg)',
    title: {
      'en-US': 'Week 38–40: Full-Term Maturation',
      'hi-IN': 'सप्ताह 38–40: पूर्ण परिपक्वता',
      'bn-IN': 'সপ্তাহ ৩৮–৪০: পূর্ণাঙ্গ বিকাশ ও প্রসব প্রস্তুতি',
    },
    developmentNotes: {
      'en-US': 'Lungs, thermoregulation, grasping/suckling reflexes, and maternal IgG antibody transfer complete readiness for extra-uterine life.',
      'hi-IN': 'फेफड़े, ताप नियंत्रण और रोग प्रतिरोधक एंटीबॉडी पूर्णतः तैयार हो जाते हैं।',
      'bn-IN': 'ফুসফুস, তাপমাত্রা নিয়ন্ত্রণ এবং মায়ের শরীর থেকে প্রাপ্ত রোগপ্রতিরোধক অ্যান্টিবডি জন্মের জন্য প্রস্তুত হয়।',
    },
  },
];

export async function answerBiologyQuestion(params: {
  question: string;
  language: StudioLanguage;
  topicContext?: string;
}): Promise<{ answer: string; disclaimer: string }> {
  const disclaimer =
    'Educational biology information only — consult a qualified physician or medical textbook for personal healthcare decisions.';

  if (!ai) {
    const langHint =
      params.language === 'hi-IN'
        ? 'चिकित्सा जीवविज्ञान संदर्भ:'
        : params.language === 'bn-IN'
        ? 'মেডিকেল বায়োলজি তথ্য:'
        : 'Medical Biology Reference:';
    return {
      answer: `${langHint} ${params.question.trim()} — Human anatomy & reproductive biology coordinate via hypothalamic-pituitary hormones (GnRH, FSH, LH), cellular gamete division (meiosis), and vascular organ support. Explore the interactive 3D layers, 28-day cycle chart, and Week 1–40 pregnancy slider above for visual structure details.`,
      disclaimer,
    };
  }

  const langLabel =
    params.language === 'hi-IN'
      ? 'Respond in clear, respectful academic Hindi (Devanagari script).'
      : params.language === 'bn-IN'
      ? 'Respond in clear, respectful academic Bengali (Bangla script).'
      : 'Respond in clear, concise academic English.';

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      store: false,
      system_instruction: `You are a university human anatomy and reproductive biology professor. Explain mechanisms accurately, non-erotically, and scientifically for biology students. ${langLabel} Keep responses under 180 words and well-structured.`,
      input: [
        params.topicContext ? `Active Topic: ${params.topicContext}` : '',
        `Student Question: ${params.question.trim()}`,
      ]
        .filter(Boolean)
        .join('\n'),
    });

    const txt = interaction.output_text?.trim();
    return {
      answer:
        txt ||
        'Biological systems operate through coordinated hormonal feedback and cellular specialization. Please try asking a more specific anatomical question.',
      disclaimer,
    };
  } catch {
    return {
      answer:
        'Educational Tutor note: The hypothalamus and anterior pituitary regulate gonadotropins (FSH & LH), governing follicle maturation, ovulation (~day 14), spermatogenesis, and endometrial support.',
      disclaimer,
    };
  }
}
