// Narakeet narrator catalogue, plus the South African official-language
// subset shown on the SA site. Voice ids are Narakeet voice ids. Preview
// MP3s live in the RAW bucket under voice-samples/<language>_<voice>.mp3
// (never in the 30-day outputs bucket).

export interface StudioVoice {
  id: string;
  label: string;
}

export interface VoiceLanguage {
  /** BCP-47 code sent to the worker (Narakeet languageCode) */
  id: string;
  label: string;
  /** Narakeet voice ids that natively speak this language */
  voices: StudioVoice[];
}

export const NARRATOR_LANGUAGES: VoiceLanguage[] = [
  {
    id: 'en-US',
    label: 'American English',
    voices: [
      { id: 'raymond', label: 'Raymond — Male, Younger' },
      { id: 'matt', label: 'Matt — Male' },
      { id: 'linda', label: 'Linda — Female, Younger' },
      { id: 'betty', label: 'Betty — Female, Warm' },
      { id: 'jessica', label: 'Jessica — Female' },
      { id: 'ben', label: 'Ben — Male' },
      { id: 'melissa', label: 'Melissa — Female' },
      { id: 'chris', label: 'Chris — Male' },
    ],
  },
  {
    id: 'en-GB',
    label: 'British English',
    voices: [
      { id: 'benedict', label: 'Benedict — Male, Mature' },
      { id: 'rosalind', label: 'Rosalind — Female' },
      { id: 'edward', label: 'Edward — Male' },
      { id: 'spencer', label: 'Spencer — Male' },
      { id: 'amy', label: 'Amy — Female, Mature, Expressive, Posh' },
      { id: 'helen', label: 'Helen — Mature, Female' },
      { id: 'ellie', label: 'Ellie — Female' },
      { id: 'george', label: 'George — Male' },
      { id: 'theodore', label: 'Theodore — Male, Mature' },
    ],
  },
  {
    id: 'en-GB-SCT',
    label: 'Scottish Accent English',
    voices: [
      { id: 'shirley', label: 'Shirley — Female, Warm' },
      { id: 'aileen', label: 'Aileen — Female, Mature' },
      { id: 'malcolm', label: 'Malcolm — Male, Younger' },
      { id: 'gerard', label: 'Gerard — Male, Mature, Heavy accent' },
    ],
  },
  {
    id: 'en-GB-WLS',
    label: 'Welsh Accent English',
    voices: [
      { id: 'cerys', label: 'Cerys — Female, Northern' },
      { id: 'gareth', label: 'Gareth — Male, Southern' },
      { id: 'megan', label: 'Megan — Female, Southern' },
      { id: 'floyd', label: 'Floyd — Male, Northern' },
    ],
  },
  {
    id: 'en-CA',
    label: 'Canadian English',
    voices: [
      { id: 'ryan', label: 'Ryan — Male' },
      { id: 'pamela', label: 'Pamela — Female' },
      { id: 'deborah', label: 'Deborah — Female' },
    ],
  },
  {
    id: 'en-AU',
    label: 'Australian English',
    voices: [
      { id: 'graham', label: 'Graham — Male, Warm, Smooth' },
      { id: 'gail', label: 'Gail — Female, Calm, Friendly' },
      { id: 'kylie', label: 'Kylie — Female, Younger, Calm' },
      { id: 'liam', label: 'Liam — Male, Warm, Excited' },
    ],
  },
  {
    id: 'en-NZ',
    label: 'New Zealand Accent English',
    voices: [
      { id: 'keith', label: 'Keith — Male' },
      { id: 'brooke', label: 'Brooke — Female' },
      { id: 'rose', label: 'Rose — Female' },
    ],
  },
  {
    id: 'en-IE',
    label: 'Irish Accent English',
    voices: [
      { id: 'cillian', label: 'Cillian — Male' },
      { id: 'saoirse', label: 'Saoirse — Female' },
    ],
  },
  {
    id: 'en-IN',
    label: 'Indian Accent English',
    voices: [
      { id: 'neerja', label: 'Neerja — Female' },
      { id: 'prabhat', label: 'Prabhat — Male' },
      { id: 'sheela', label: 'Sheela — Female' },
      { id: 'devika', label: 'Devika — Female, Expressive' },
      { id: 'manish', label: 'Manish — Male' },
      { id: 'vidya', label: 'Vidya — Female' },
      { id: 'rishi', label: 'Rishi — Male' },
      { id: 'himesh', label: 'Himesh — Male' },
    ],
  },
  {
    id: 'en-NG',
    label: 'Nigerian Accent English',
    voices: [
      { id: 'obinna', label: 'Obinna — Male' },
      { id: 'thandiwe', label: 'Thandiwe — Female' },
      { id: 'emeka', label: 'Emeka — Male, Mature, Expressive' },
    ],
  },
  {
    id: 'en-PH',
    label: 'Filipino Accent English',
    voices: [
      { id: 'manny', label: 'Manny — Male' },
      { id: 'elma', label: 'Elma — Female' },
    ],
  },
  {
    id: 'en-SG',
    label: 'Singaporean Accent English',
    voices: [
      { id: 'ava', label: 'Ava — Female' },
      { id: 'jayden', label: 'Jayden — Male' },
      { id: 'zara', label: 'Zara — Female' },
      { id: 'evelyn', label: 'Evelyn — Female' },
    ],
  },
  {
    id: 'sq-AL',
    label: 'Albanian',
    voices: [
      { id: 'arben', label: 'Arben — Male' },
      { id: 'besa', label: 'Besa — Female' },
    ],
  },
  {
    id: 'am-ET',
    label: 'Amharic',
    voices: [
      { id: 'girum', label: 'Girum — Male' },
      { id: 'amleset', label: 'Amleset — Female' },
      { id: 'meseret', label: 'Meseret — Female, Warm, Casual' },
      { id: 'mesfin', label: 'Mesfin — Male, Calm' },
    ],
  },
  {
    id: 'ti-ET',
    label: 'Tigrinya',
    voices: [
      { id: 'hirut', label: 'Hirut — Female' },
      { id: 'mekdes', label: 'Mekdes — Female, Professional' },
      { id: 'kidane', label: 'Kidane — Male, Calm' },
      { id: 'sebhat', label: 'Sebhat — Male, Professional' },
    ],
  },
  {
    id: 'om-ET',
    label: 'Oromo',
    voices: [
      { id: 'amane', label: 'Amane — Female, Professional, Engaging' },
      { id: 'mamo', label: 'Mamo — Male, Serious, Professional' },
    ],
  },
  {
    id: 'ha-NG',
    label: 'Hausa',
    voices: [
      { id: 'garba', label: 'Garba — Male, Calm' },
    ],
  },
  {
    id: 'ar-XA',
    label: 'Arabic',
    voices: [
      { id: 'farah', label: 'Farah — Female, Emirati' },
      { id: 'haifa', label: 'Haifa — Female, Iraqi' },
      { id: 'khaled', label: 'Khaled — Male, Emirati' },
      { id: 'khaled-egypt', label: 'Khaled-egypt — Male, Egyptian' },
      { id: 'daud', label: 'Daud — Male, Tunisian' },
      { id: 'majida', label: 'Majida — Female, Lebanese' },
      { id: 'ziad', label: 'Ziad — Male, Lebanese' },
      { id: 'samira', label: 'Samira — Female, Omani' },
      { id: 'amina', label: 'Amina — Female, Emirati' },
      { id: 'suleiman', label: 'Suleiman — Male, Emirati' },
      { id: 'heba', label: 'Heba — Female, Egyptian' },
    ],
  },
  {
    id: 'hy-AM',
    label: 'Armenian',
    voices: [
      { id: 'nune', label: 'Nune — Female' },
      { id: 'tigran', label: 'Tigran — Male' },
    ],
  },
  {
    id: 'as-IN',
    label: 'Assamese',
    voices: [
      { id: 'jahnu', label: 'Jahnu — Male' },
      { id: 'rimpi', label: 'Rimpi — Female' },
    ],
  },
  {
    id: 'az-AZ',
    label: 'Azerbaijani',
    voices: [
      { id: 'tofiq', label: 'Tofiq — Male' },
      { id: 'zemfira', label: 'Zemfira — Female' },
    ],
  },
  {
    id: 'bn-BD',
    label: 'Bangla (Bangladesh)',
    voices: [
      { id: 'mahiya', label: 'Mahiya — Female' },
      { id: 'salman', label: 'Salman — Male' },
    ],
  },
  {
    id: 'bn-IN',
    label: 'Bangla (West Bengal, India)',
    voices: [
      { id: 'arpita', label: 'Arpita — Female' },
      { id: 'prosenjit', label: 'Prosenjit — Male' },
    ],
  },
  {
    id: 'eu-ES',
    label: 'Basque',
    voices: [
      { id: 'aitor', label: 'Aitor — Male' },
      { id: 'leire', label: 'Leire — Female' },
    ],
  },
  {
    id: 'bs-BA',
    label: 'Bosnian',
    voices: [
      { id: 'mujo', label: 'Mujo — Male' },
      { id: 'suada', label: 'Suada — Female' },
    ],
  },
  {
    id: 'bg-BG',
    label: 'Bulgarian',
    voices: [
      { id: 'desislava', label: 'Desislava — Female' },
      { id: 'kiril', label: 'Kiril — Male' },
    ],
  },
  {
    id: 'my-MM',
    label: 'Burmese',
    voices: [
      { id: 'zeya', label: 'Zeya — Male' },
      { id: 'sanda', label: 'Sanda — Female' },
    ],
  },
  {
    id: 'ca-ES',
    label: 'Catalan',
    voices: [
      { id: 'silvia', label: 'Silvia — Female' },
      { id: 'jordi', label: 'Jordi — Male' },
    ],
  },
  {
    id: 'cmn-CN',
    label: 'Chinese (Mandarin)',
    voices: [
      { id: 'yifei', label: 'Yifei — Female' },
      { id: 'jing', label: 'Jing — Male' },
      { id: 'xinyan', label: 'Xinyan — Female, Mature' },
      { id: 'hua', label: 'Hua — Female' },
      { id: 'mei', label: 'Mei — Female, Younger' },
      { id: 'guochao', label: 'Guochao — Male, Expressive' },
      { id: 'tao', label: 'Tao — Male, Younger, Expressive' },
      { id: 'lijuan', label: 'Lijuan — Female, Mature, Expressive' },
      { id: 'tingting', label: 'Tingting — Female, Younger, Expressive' },
      { id: 'hai', label: 'Hai — Male, Mature' },
      { id: 'xiulan', label: 'Xiulan — Female, Younger' },
      { id: 'meilan', label: 'Meilan — Female' },
      { id: 'kaige', label: 'Kaige — Male' },
      { id: 'daoming', label: 'Daoming — Male, Younger' },
      { id: 'cheng', label: 'Cheng — Male, Mature' },
    ],
  },
  {
    id: 'cmn-TW',
    label: 'Taiwanese Mandarin',
    voices: [
      { id: 'yili', label: 'Yili — Female' },
      { id: 'baoguo', label: 'Baoguo — Male' },
      { id: 'yumei', label: 'Yumei — Female' },
      { id: 'feng', label: 'Feng — Male, Mature' },
    ],
  },
  {
    id: 'cmn-HK',
    label: 'Cantonese',
    voices: [
      { id: 'man-chi', label: 'Man-chi — Female' },
      { id: 'wing-yi', label: 'Wing-yi — Female, Younger' },
      { id: 'kong-sang', label: 'Kong-sang — Male, Younger' },
      { id: 'ji-dan', label: 'Ji-dan — Male' },
    ],
  },
  {
    id: 'hr-HR',
    label: 'Croatian',
    voices: [
      { id: 'jasna', label: 'Jasna — Female' },
      { id: 'zoran', label: 'Zoran — Male' },
    ],
  },
  {
    id: 'cs-CZ',
    label: 'Czech',
    voices: [
      { id: 'ladislav', label: 'Ladislav — Male' },
      { id: 'jana', label: 'Jana — Female' },
    ],
  },
  {
    id: 'da-DK',
    label: 'Danish',
    voices: [
      { id: 'iben', label: 'Iben — Female' },
      { id: 'lars', label: 'Lars — Male' },
      { id: 'rie', label: 'Rie — Female, Younger' },
      { id: 'anders', label: 'Anders — Male, Younger' },
    ],
  },
  {
    id: 'nl-NL',
    label: 'Dutch',
    voices: [
      { id: 'famke', label: 'Famke — Female' },
      { id: 'lotte', label: 'Lotte — Female' },
      { id: 'bas', label: 'Bas — Male' },
      { id: 'willem', label: 'Willem — Male' },
    ],
  },
  {
    id: 'nl-BE',
    label: 'Flemish Dutch',
    voices: [
      { id: 'koen', label: 'Koen — Male' },
      { id: 'veerle', label: 'Veerle — Female' },
      { id: 'maaike', label: 'Maaike — Female' },
      { id: 'wim', label: 'Wim — Male' },
    ],
  },
  {
    id: 'et-EE',
    label: 'Estonian',
    voices: [
      { id: 'pille', label: 'Pille — Female' },
      { id: 'kaarel', label: 'Kaarel — Male' },
    ],
  },
  {
    id: 'fi-FI',
    label: 'Finnish',
    voices: [
      { id: 'juha', label: 'Juha — Male' },
      { id: 'eevi', label: 'Eevi — Female' },
      { id: 'saara', label: 'Saara — Female' },
    ],
  },
  {
    id: 'fil-PH',
    label: 'Filipino',
    voices: [
      { id: 'piolo', label: 'Piolo — Male, Expressive' },
      { id: 'bianca', label: 'Bianca — Female' },
      { id: 'maricel', label: 'Maricel — Female' },
      { id: 'jomari', label: 'Jomari — Male' },
    ],
  },
  {
    id: 'fr-FR',
    label: 'French',
    voices: [
      { id: 'guillaume', label: 'Guillaume — Male' },
      { id: 'yvette', label: 'Yvette — Female' },
      { id: 'vincent', label: 'Vincent — Male' },
      { id: 'brigitte', label: 'Brigitte — Female' },
      { id: 'louise', label: 'Louise — Female' },
      { id: 'cyrille', label: 'Cyrille — Male' },
      { id: 'pierre', label: 'Pierre — Male' },
      { id: 'vivienne', label: 'Vivienne — Female' },
    ],
  },
  {
    id: 'fr-CA',
    label: 'Canadian French',
    voices: [
      { id: 'audrey', label: 'Audrey — Female' },
      { id: 'serge', label: 'Serge — Male' },
      { id: 'luc', label: 'Luc — Male' },
      { id: 'celine', label: 'Celine — Female' },
    ],
  },
  {
    id: 'fr-BE',
    label: 'Belgian French',
    voices: [
      { id: 'laetitia', label: 'Laetitia — Female' },
      { id: 'fabrice', label: 'Fabrice — Male' },
      { id: 'justine', label: 'Justine — Female' },
    ],
  },
  {
    id: 'fr-CH',
    label: 'Swiss French',
    voices: [
      { id: 'matthieu', label: 'Matthieu — Male' },
      { id: 'ariane', label: 'Ariane — Female' },
    ],
  },
  {
    id: 'gl-ES',
    label: 'Galician',
    voices: [
      { id: 'gonzalo', label: 'Gonzalo — Male' },
      { id: 'amada', label: 'Amada — Female' },
    ],
  },
  {
    id: 'de-DE',
    label: 'German',
    voices: [
      { id: 'andreas', label: 'Andreas — Male, Younger' },
      { id: 'martina', label: 'Martina — Female' },
      { id: 'klara', label: 'Klara — Female' },
      { id: 'bruno', label: 'Bruno — Male' },
      { id: 'saskia', label: 'Saskia — Female, Younger' },
      { id: 'dieter', label: 'Dieter — Male' },
      { id: 'birgit', label: 'Birgit — Female, Mature' },
      { id: 'armin', label: 'Armin — Male' },
    ],
  },
  {
    id: 'de-CH',
    label: 'Swiss German',
    voices: [
      { id: 'heidi', label: 'Heidi — Female' },
      { id: 'ursina', label: 'Ursina — Female' },
    ],
  },
  {
    id: 'de-AT',
    label: 'Austrian German',
    voices: [
      { id: 'fritzi', label: 'Fritzi — Female' },
      { id: 'franz', label: 'Franz — Male' },
    ],
  },
  {
    id: 'ka-GE',
    label: 'Georgian',
    voices: [
      { id: 'tornike', label: 'Tornike — Male' },
      { id: 'nino', label: 'Nino — Female' },
    ],
  },
  {
    id: 'el-GR',
    label: 'Greek',
    voices: [
      { id: 'afroditi', label: 'Afroditi — Female' },
      { id: 'dimitris', label: 'Dimitris — Male' },
      { id: 'eleni', label: 'Eleni — Female' },
    ],
  },
  {
    id: 'gu-IN',
    label: 'Gujarati',
    voices: [
      { id: 'pratik', label: 'Pratik — Male' },
      { id: 'manasi', label: 'Manasi — Female' },
      { id: 'asha', label: 'Asha — Female' },
      { id: 'ramesh', label: 'Ramesh — Male' },
    ],
  },
  {
    id: 'he-IL',
    label: 'Hebrew',
    voices: [
      { id: 'ayelet', label: 'Ayelet — Female' },
      { id: 'lior', label: 'Lior — Male' },
      { id: 'tamar', label: 'Tamar — Female' },
      { id: 'erez', label: 'Erez — Male' },
      { id: 'nurit', label: 'Nurit — Female' },
      { id: 'doron', label: 'Doron — Male' },
      { id: 'hadas', label: 'Hadas — Female' },
    ],
  },
  {
    id: 'hi-IN',
    label: 'Hindi',
    voices: [
      { id: 'amitabh', label: 'Amitabh — Male' },
      { id: 'kareena', label: 'Kareena — Female' },
      { id: 'aditi', label: 'Aditi — Female' },
      { id: 'preeti', label: 'Preeti — Female' },
      { id: 'mehar', label: 'Mehar — Male' },
      { id: 'nitesh', label: 'Nitesh — Male' },
      { id: 'sushma', label: 'Sushma — Female' },
      { id: 'sunil', label: 'Sunil — Male' },
    ],
  },
  {
    id: 'hu-HU',
    label: 'Hungarian',
    voices: [
      { id: 'eszter', label: 'Eszter — Female' },
      { id: 'vilmos', label: 'Vilmos — Male' },
    ],
  },
  {
    id: 'is-IS',
    label: 'Icelandic',
    voices: [
      { id: 'steinunn', label: 'Steinunn — Female' },
      { id: 'ingvar', label: 'Ingvar — Male' },
    ],
  },
  {
    id: 'it-IT',
    label: 'Italian',
    voices: [
      { id: 'vittorio', label: 'Vittorio — Male' },
      { id: 'isabella', label: 'Isabella — Female' },
      { id: 'gina', label: 'Gina — Female' },
      { id: 'alessandra', label: 'Alessandra — Female' },
      { id: 'federica', label: 'Federica — Female' },
      { id: 'leonardo', label: 'Leonardo — Male' },
      { id: 'lorenzo', label: 'Lorenzo — Male' },
      { id: 'tommaso', label: 'Tommaso — Male' },
    ],
  },
  {
    id: 'id-ID',
    label: 'Indonesian',
    voices: [
      { id: 'agung', label: 'Agung — Male, Expressive' },
      { id: 'bethari', label: 'Bethari — Female, Expressive' },
      { id: 'budiwati', label: 'Budiwati — Female' },
      { id: 'abyasa', label: 'Abyasa — Male' },
      { id: 'banyu', label: 'Banyu — Male' },
      { id: 'mawar', label: 'Mawar — Female' },
    ],
  },
  {
    id: 'ga-IE',
    label: 'Irish',
    voices: [
      { id: 'aoife', label: 'Aoife — Female' },
      { id: 'eamon', label: 'Eamon — Male' },
      { id: 'dearbhla', label: 'Dearbhla — Female, Ulster' },
    ],
  },
  {
    id: 'ja-JP',
    label: 'Japanese',
    voices: [
      { id: 'hideaki', label: 'Hideaki — Male' },
      { id: 'kaori', label: 'Kaori — Female' },
      { id: 'kenji', label: 'Kenji — Male' },
      { id: 'kuniko', label: 'Kuniko — Female' },
      { id: 'toshiro', label: 'Toshiro — Male' },
      { id: 'yuriko', label: 'Yuriko — Female' },
      { id: 'akira', label: 'Akira — Male' },
      { id: 'kasumi', label: 'Kasumi — Female' },
    ],
  },
  {
    id: 'jv-ID',
    label: 'Javanese',
    voices: [
      { id: 'riyanto', label: 'Riyanto — Male' },
      { id: 'isyana', label: 'Isyana — Female' },
    ],
  },
  {
    id: 'kn-IN',
    label: 'Kannada',
    voices: [
      { id: 'bhavana', label: 'Bhavana — Female' },
      { id: 'anil', label: 'Anil — Male' },
      { id: 'nabha', label: 'Nabha — Female' },
      { id: 'rahul', label: 'Rahul — Male' },
    ],
  },
  {
    id: 'kk-KZ',
    label: 'Kazakh',
    voices: [
      { id: 'gulshat', label: 'Gulshat — Female, Cyrillic' },
      { id: 'berik', label: 'Berik — Male, Cyrillic' },
    ],
  },
  {
    id: 'km-KH',
    label: 'Khmer',
    voices: [
      { id: 'sovath', label: 'Sovath — Male' },
      { id: 'nisa', label: 'Nisa — Female' },
    ],
  },
  {
    id: 'ko-KR',
    label: 'Korean',
    voices: [
      { id: 'dong-min', label: 'Dong-min — Male' },
      { id: 'chae-won', label: 'Chae-won — Female' },
      { id: 'min-ho', label: 'Min-ho — Male' },
      { id: 'seo-yeon', label: 'Seo-yeon — Female' },
      { id: 'tae-hee', label: 'Tae-hee — Female' },
      { id: 'joon-gi', label: 'Joon-gi — Male' },
      { id: 'in-guk', label: 'In-guk — Male' },
      { id: 'hye-rim', label: 'Hye-rim — Female' },
    ],
  },
  {
    id: 'lo-LA',
    label: 'Lao',
    voices: [
      { id: 'tonkham', label: 'Tonkham — Female' },
      { id: 'outhine', label: 'Outhine — Male' },
    ],
  },
  {
    id: 'lv-LV',
    label: 'Latvian',
    voices: [
      { id: 'kristaps', label: 'Kristaps — Male' },
    ],
  },
  {
    id: 'lt-LT',
    label: 'Lithuanian',
    voices: [
      { id: 'jurga', label: 'Jurga — Female' },
      { id: 'vaida', label: 'Vaida — Female' },
      { id: 'arvydas', label: 'Arvydas — Male' },
    ],
  },
  {
    id: 'mk-MK',
    label: 'Macedonian',
    voices: [
      { id: 'vlatko', label: 'Vlatko — Male' },
      { id: 'nina', label: 'Nina — Female' },
    ],
  },
  {
    id: 'ml-IN',
    label: 'Malayalam',
    voices: [
      { id: 'ajay', label: 'Ajay — Male' },
      { id: 'uma', label: 'Uma — Female' },
      { id: 'karthika', label: 'Karthika — Female' },
      { id: 'murali', label: 'Murali — Male' },
    ],
  },
  {
    id: 'ms-MY',
    label: 'Malaysian',
    voices: [
      { id: 'taufan', label: 'Taufan — Male' },
      { id: 'mayang', label: 'Mayang — Female' },
      { id: 'intan', label: 'Intan — Female' },
      { id: 'tuah', label: 'Tuah — Male' },
    ],
  },
  {
    id: 'mt-MT',
    label: 'Maltese',
    voices: [
      { id: 'corazon', label: 'Corazon — Female' },
      { id: 'dominic', label: 'Dominic — Male' },
    ],
  },
  {
    id: 'mr-IN',
    label: 'Marathi',
    voices: [
      { id: 'shahana', label: 'Shahana — Female' },
      { id: 'mohnish', label: 'Mohnish — Male' },
    ],
  },
  {
    id: 'mn-MN',
    label: 'Mongolian',
    voices: [
      { id: 'ganbaatar', label: 'Ganbaatar — Male' },
      { id: 'ankhmaa', label: 'Ankhmaa — Female' },
    ],
  },
  {
    id: 'ne-NP',
    label: 'Nepali',
    voices: [
      { id: 'lhakpa', label: 'Lhakpa — Female' },
      { id: 'tenzing', label: 'Tenzing — Male' },
    ],
  },
  {
    id: 'nb-NO',
    label: 'Norwegian',
    voices: [
      { id: 'aksel', label: 'Aksel — Male' },
      { id: 'sonja', label: 'Sonja — Female' },
      { id: 'astrid', label: 'Astrid — Female' },
      { id: 'nora', label: 'Nora — Female' },
      { id: 'solveig', label: 'Solveig — Female' },
      { id: 'einar', label: 'Einar — Male' },
      { id: 'sigrid', label: 'Sigrid — Female' },
      { id: 'ole', label: 'Ole — Male' },
    ],
  },
  {
    id: 'or-IN',
    label: 'Odia',
    voices: [
      { id: 'baisali', label: 'Baisali — Female' },
      { id: 'ramakanta', label: 'Ramakanta — Male' },
    ],
  },
  {
    id: 'ps-AF',
    label: 'Pashto',
    voices: [
      { id: 'dilawar', label: 'Dilawar — Male' },
      { id: 'badrai', label: 'Badrai — Female' },
    ],
  },
  {
    id: 'fa-IR',
    label: 'Persian',
    voices: [
      { id: 'reza', label: 'Reza — Male' },
      { id: 'shohreh', label: 'Shohreh — Female' },
    ],
  },
  {
    id: 'pl-PL',
    label: 'Polish',
    voices: [
      { id: 'danuta', label: 'Danuta — Female' },
      { id: 'tadeusz', label: 'Tadeusz — Male' },
      { id: 'dagmara', label: 'Dagmara — Female' },
      { id: 'andrzej', label: 'Andrzej — Male' },
    ],
  },
  {
    id: 'pt-PT',
    label: 'Portuguese',
    voices: [
      { id: 'lurdes', label: 'Lurdes — Female' },
      { id: 'arnaldo', label: 'Arnaldo — Male' },
      { id: 'henriqueta', label: 'Henriqueta — Female' },
      { id: 'ines', label: 'Ines — Female' },
      { id: 'benedita', label: 'Benedita — Female' },
      { id: 'rogerio', label: 'Rogerio — Male' },
      { id: 'margarida', label: 'Margarida — Female' },
    ],
  },
  {
    id: 'pt-BR',
    label: 'Brazilian Portuguese',
    voices: [
      { id: 'gisele', label: 'Gisele — Female' },
      { id: 'luciano', label: 'Luciano — Male' },
      { id: 'luz', label: 'Luz — Female' },
      { id: 'vasco', label: 'Vasco — Male' },
      { id: 'bernardo', label: 'Bernardo — Male' },
      { id: 'fernanda', label: 'Fernanda — Female' },
      { id: 'agueda', label: 'Agueda — Female' },
      { id: 'pedro', label: 'Pedro — Male' },
    ],
  },
  {
    id: 'pa-IN',
    label: 'Punjabi',
    voices: [
      { id: 'inderjit', label: 'Inderjit — Male' },
      { id: 'amrita', label: 'Amrita — Female' },
    ],
  },
  {
    id: 'ro-RO',
    label: 'Romanian',
    voices: [
      { id: 'alina', label: 'Alina — Female' },
      { id: 'alexandru', label: 'Alexandru — Male' },
    ],
  },
  {
    id: 'ru-RU',
    label: 'Russian',
    voices: [
      { id: 'irina', label: 'Irina — Female' },
      { id: 'vladimir', label: 'Vladimir — Male' },
      { id: 'vera', label: 'Vera — Female' },
      { id: 'olga', label: 'Olga — Female' },
      { id: 'ivan', label: 'Ivan — Male' },
      { id: 'oksana', label: 'Oksana — Female' },
      { id: 'igor', label: 'Igor — Male' },
    ],
  },
  {
    id: 'si-LK',
    label: 'Sinhala',
    voices: [
      { id: 'sanath', label: 'Sanath — Male' },
      { id: 'dilhani', label: 'Dilhani — Female' },
    ],
  },
  {
    id: 'sr-RS',
    label: 'Serbian',
    voices: [
      { id: 'lazar', label: 'Lazar — Male' },
      { id: 'milica', label: 'Milica — Female' },
    ],
  },
  {
    id: 'sk-SK',
    label: 'Slovak',
    voices: [
      { id: 'juraj', label: 'Juraj — Male' },
      { id: 'zuzana', label: 'Zuzana — Female' },
      { id: 'ivana', label: 'Ivana — Female' },
    ],
  },
  {
    id: 'sl-SI',
    label: 'Slovene',
    voices: [
      { id: 'mojca', label: 'Mojca — Female' },
      { id: 'janez', label: 'Janez — Male' },
    ],
  },
  {
    id: 'so-SO',
    label: 'Somali',
    voices: [
      { id: 'cabdi', label: 'Cabdi — Male' },
      { id: 'xawa', label: 'Xawa — Female' },
    ],
  },
  {
    id: 'es-ES',
    label: 'Spanish',
    voices: [
      { id: 'alejandra', label: 'Alejandra — Female' },
      { id: 'rafael', label: 'Rafael — Male' },
      { id: 'emilio', label: 'Emilio — Male' },
      { id: 'aurora', label: 'Aurora — Female' },
      { id: 'enrique', label: 'Enrique — Male' },
      { id: 'beatriz', label: 'Beatriz — Female' },
      { id: 'jorge', label: 'Jorge — Male' },
      { id: 'dolores', label: 'Dolores — Female' },
    ],
  },
  {
    id: 'es-US',
    label: 'American Spanish',
    voices: [
      { id: 'hector', label: 'Hector — Male' },
      { id: 'lola', label: 'Lola — Female' },
      { id: 'carmen', label: 'Carmen — Female' },
      { id: 'armando', label: 'Armando — Male' },
      { id: 'diego', label: 'Diego — Male' },
    ],
  },
  {
    id: 'es-MX',
    label: 'Mexican Spanish',
    voices: [
      { id: 'ramona', label: 'Ramona — Female' },
      { id: 'javier', label: 'Javier — Male' },
      { id: 'paola', label: 'Paola — Female' },
      { id: 'eiza', label: 'Eiza — Female' },
      { id: 'guadalupe', label: 'Guadalupe — Female' },
      { id: 'alberto', label: 'Alberto — Male' },
      { id: 'cesar', label: 'Cesar — Male' },
      { id: 'alonso', label: 'Alonso — Male' },
    ],
  },
  {
    id: 'es-PR',
    label: 'Puerto Rican Spanish',
    voices: [
      { id: 'margarita', label: 'Margarita — Female' },
      { id: 'rodrigo', label: 'Rodrigo — Male' },
    ],
  },
  {
    id: 'su-ID',
    label: 'Sundanese',
    voices: [
      { id: 'atep', label: 'Atep — Male' },
      { id: 'asyifa', label: 'Asyifa — Female' },
    ],
  },
  {
    id: 'sv-SE',
    label: 'Swedish',
    voices: [
      { id: 'elsa', label: 'Elsa — Female' },
      { id: 'erik', label: 'Erik — Male' },
      { id: 'greta', label: 'Greta — Female' },
      { id: 'hedvig', label: 'Hedvig — Female' },
      { id: 'freja', label: 'Freja — Female' },
      { id: 'niklas', label: 'Niklas — Male' },
      { id: 'ingrid', label: 'Ingrid — Female' },
      { id: 'stellan', label: 'Stellan — Male' },
    ],
  },
  {
    id: 'sw-KE',
    label: 'Swahili',
    voices: [
      { id: 'ngina', label: 'Ngina — Female, Kenyan' },
      { id: 'uhuru', label: 'Uhuru — Male, Kenyan' },
      { id: 'rehema', label: 'Rehema — Female, Tanzanian' },
      { id: 'kassim', label: 'Kassim — Male, Tanzanian' },
      { id: 'selemani', label: 'Selemani — Male, Tanzanian' },
      { id: 'shaaban', label: 'Shaaban — Male, Tanzanian, Energetic' },
    ],
  },
  {
    id: 'ta-IN',
    label: 'Tamil',
    voices: [
      { id: 'aparna', label: 'Aparna — Female' },
      { id: 'vijay', label: 'Vijay — Male' },
    ],
  },
  {
    id: 'te-IN',
    label: 'Telugu',
    voices: [
      { id: 'ramakrishna', label: 'Ramakrishna — Male' },
      { id: 'lalita', label: 'Lalita — Female' },
    ],
  },
  {
    id: 'th-TH',
    label: 'Thai',
    voices: [
      { id: 'somsak', label: 'Somsak — Male' },
      { id: 'malee', label: 'Malee — Female' },
      { id: 'anong', label: 'Anong — Female' },
      { id: 'suwanna', label: 'Suwanna — Female' },
    ],
  },
  {
    id: 'ven-ZA',
    label: 'Tshivenda',
    voices: [
      { id: 'mulalo', label: 'Mulalo — Male' },
    ],
  },
  {
    id: 'tr-TR',
    label: 'Turkish',
    voices: [
      { id: 'murat', label: 'Murat — Male' },
      { id: 'sibel', label: 'Sibel — Female' },
      { id: 'leyla', label: 'Leyla — Female' },
      { id: 'kemal', label: 'Kemal — Male' },
    ],
  },
  {
    id: 'uk-UA',
    label: 'Ukrainian',
    voices: [
      { id: 'oleksandr', label: 'Oleksandr — Male' },
      { id: 'svitlana', label: 'Svitlana — Female' },
      { id: 'lesia', label: 'Lesia — Female' },
    ],
  },
  {
    id: 'ur-PK',
    label: 'Urdu',
    voices: [
      { id: 'imran', label: 'Imran — Male' },
      { id: 'mawra', label: 'Mawra — Female' },
    ],
  },
  {
    id: 'uz-UZ',
    label: 'Uzbek',
    voices: [
      { id: 'shavkat', label: 'Shavkat — Male, Latin' },
      { id: 'zulfiya', label: 'Zulfiya — Female, Latin' },
    ],
  },
  {
    id: 'vi-VN',
    label: 'Vietnamese',
    voices: [
      { id: 'nga', label: 'Nga — Female' },
      { id: 'minh', label: 'Minh — Male' },
      { id: 'hoa', label: 'Hoa — Female' },
      { id: 'quang', label: 'Quang — Male' },
    ],
  },
  {
    id: 'cy-GB',
    label: 'Welsh',
    voices: [
      { id: 'rhys', label: 'Rhys — Male' },
      { id: 'gwen', label: 'Gwen — Female' },
      { id: 'bethan', label: 'Bethan — Female, Northern' },
      { id: 'hywel', label: 'Hywel — Male, Southern' },
    ],
  },
  // Official South African languages kept in the worker catalogue. These were
  // part of the International site before the global list landed; keeping them
  // here lets existing drafts/projects resolve instead of silently falling
  // back to American English.
  {
    id: 'af-ZA',
    label: 'Afrikaans',
    voices: [
      { id: 'rolanda', label: 'Rolanda — Female' },
      { id: 'jochem', label: 'Jochem — Male' },
      { id: 'joost', label: 'Joost — Male' },
      { id: 'laurika', label: 'Laurika — Female' },
    ],
  },
  {
    id: 'en-ZA',
    label: 'English (South Africa)',
    voices: [
      { id: 'aletta', label: 'Allette — SA' },
      { id: 'charlize', label: 'Charlize — SA' },
      { id: 'piet', label: 'Piet — SA' },
      { id: 'riaan', label: 'Riaan — SA' },
      { id: 'amy', label: 'Amy — UK' },
      { id: 'spencer', label: 'Spencer — UK' },
      { id: 'linda', label: 'Linda — USA' },
      { id: 'sarah', label: 'Sara — USA' },
      { id: 'raymond', label: 'Raymond — USA' },
      { id: 'tom', label: 'Tom — USA' },
    ],
  },
  {
    id: 'nso-ZA',
    label: 'Sepedi (Northern Sotho)',
    voices: [
      { id: 'mpho', label: 'Mpho — Female' },
      { id: 'mogau', label: 'Mogau — Male' },
    ],
  },
  {
    id: 'st-ZA',
    label: 'Sesotho (Southern Sotho)',
    voices: [{ id: 'palesa', label: 'Palesa — Female' }],
  },
  {
    id: 'tn-ZA',
    label: 'Setswana',
    voices: [{ id: 'bokang', label: 'Bokang — Female' }],
  },
  {
    id: 'xh-ZA',
    label: 'isiXhosa',
    voices: [
      { id: 'thabo', label: 'Thabo — Male' },
      { id: 'lindiwe', label: 'Lindiwe — Female' },
    ],
  },
  {
    id: 'zu-ZA',
    label: 'isiZulu',
    voices: [
      { id: 'nandi', label: 'Nandi — Female' },
      { id: 'menzi', label: 'Menzi — Male' },
      { id: 'zanele', label: 'Zanele — Female' },
      { id: 'themba', label: 'Themba — Male' },
    ],
  },
  {
    id: 'ssw-ZA',
    label: 'siSwati',
    voices: [{ id: 'nomcebo', label: 'Nomcebo — Female' }],
  },
  {
    id: 'tso-ZA',
    label: 'Xitsonga',
    voices: [{ id: 'basetsana', label: 'Basetsana — Female' }],
  },
  {
    id: 'nr-ZA',
    label: 'isiNdebele (Southern Ndebele)',
    voices: [{ id: 'dumisani', label: 'Dumisani — Male' }],
  },
];

/** The 11 official South African languages shown on the SA site, in display order. */
export const SA_OFFICIAL_LANGUAGE_IDS = [
  'af-ZA', 'en-ZA', 'nso-ZA', 'st-ZA', 'tn-ZA', 'ven-ZA',
  'xh-ZA', 'zu-ZA', 'ssw-ZA', 'tso-ZA', 'nr-ZA',
] as const;
const SA_OFFICIAL_LANGUAGE_SET = new Set<string>(SA_OFFICIAL_LANGUAGE_IDS);
export const SA_LANGUAGES: VoiceLanguage[] = SA_OFFICIAL_LANGUAGE_IDS
  .map(id => NARRATOR_LANGUAGES.find(l => l.id === id))
  .filter((l): l is VoiceLanguage => Boolean(l));

export const DEFAULT_VOICE_LANGUAGE = 'en-ZA';
export const DEFAULT_VOICE_ID = 'aletta';

// The old catalogue grouped these South African English voices under en-US.
// They now live under en-ZA; map a stale en-US selection onto en-ZA so the
// chosen voice is kept instead of silently switching to a different one.
const LEGACY_SA_EN_VOICE_IDS = new Set([
  'aletta', 'charlize', 'piet', 'riaan', 'amy', 'spencer', 'linda', 'sarah', 'raymond', 'tom',
]);

/** Return one of South Africa's official language ids, falling back to SA English. */
export function normalizeLanguageId(languageId: string | null | undefined): string {
  const id = (languageId || '').trim();
  if (SA_OFFICIAL_LANGUAGE_SET.has(id)) return id;
  return DEFAULT_VOICE_LANGUAGE;
}

/**
 * Resolve a possibly stale (language, voice) pair to a valid catalogue pair.
 * Unknown languages use the voice's own language when possible; legacy
 * en-US + South African English voice selections move to en-ZA.
 */
export function resolveNarratorSelection(
  languageId: string | null | undefined,
  voiceId: string | null | undefined,
): { language: string; voice: string } {
  const rawLang = (languageId || '').trim();
  const rawVoice = (voiceId || '').trim();
  const voicesOf = (id: string) => SA_LANGUAGES.find(l => l.id === id)?.voices ?? [];
  let language = rawLang;
  if (!SA_OFFICIAL_LANGUAGE_SET.has(language)) {
    const owner = SA_LANGUAGES.find(l => l.voices.some(v => v.id === rawVoice));
    language = owner?.id ?? DEFAULT_VOICE_LANGUAGE;
  }
  let voices = voicesOf(language);
  if (
    !voices.some(v => v.id === rawVoice) &&
    language === 'en-US' &&
    LEGACY_SA_EN_VOICE_IDS.has(rawVoice) &&
    voicesOf('en-ZA').some(v => v.id === rawVoice)
  ) {
    language = 'en-ZA';
    voices = voicesOf(language);
  }
  const voice = voices.some(v => v.id === rawVoice) ? rawVoice : (voices[0]?.id ?? DEFAULT_VOICE_ID);
  return { language, voice };
}

/** Voices valid for a language — unknown ids fall back to English. */
export function voicesForLanguage(languageId: string): StudioVoice[] {
  const id = normalizeLanguageId(languageId);
  return SA_LANGUAGES.find(l => l.id === id)?.voices ?? [];
}
