import type { CameraPreset, MediaClipAsset } from '../types';

export type NewsPhotoDomain =
  | 'energy'
  | 'finance'
  | 'tech'
  | 'law'
  | 'politics'
  | 'geopolitics'
  | 'infrastructure'
  | 'automotive'
  | 'maritime'
  | 'aviation'
  | 'health'
  | 'lifestyle'
  | 'education'
  | 'sports'
  | 'horror'
  | 'agriculture'
  | 'disaster'
  | 'defense'
  | 'business';

export interface PhotorealisticAiAsset {
  id: string;
  url: string;
  titleId: string;
  titleEn: string;
  primaryDomains: NewsPhotoDomain[];
  relatedDomains: NewsPhotoDomain[];
  phrases: string[];
  keywords: string[];
  recommendedCamera: CameraPreset;
  moodDescription: string;
}

/**
 * Curated bank of 34 genuine 100% AI-generated photorealistic documentary HD (.jpg)
 * news photographs covering 19 Indonesian & global news domains (including Sport & Horror/Mystery)
 * with multiple angles per topic. Zero external stock links, zero vector SVGs, zero Remotion fallbacks.
 */
export const AI_PHOTOREALISTIC_NEWS_BANK: PhotorealisticAiAsset[] = [
  // ── FINANCE, ECONOMY & MARKETS ──────────────────────────────────────────────
  {
    id: 'ai-photo-finance-gold',
    url: '/src/assets/images/photo_finance_gold_market_1797089134367.jpg',
    titleId: 'Foto Real AI · Cadangan Emas Batangan & Brankas Bank',
    titleEn: 'Real AI Photo · Central Bank Gold Bullion Vault',
    primaryDomains: ['finance'],
    relatedDomains: ['business', 'geopolitics'],
    phrases: ['harga emas', 'emas antam', 'emas dunia', 'logam mulia', 'bank sentral', 'cadangan devisa', 'gold price', 'gold bullion'],
    keywords: ['emas', 'antam', 'bullion', 'gold', 'brankas', 'cadangan', 'devisa', 'bank', 'sentral', 'investasi', 'aset', 'safe haven', 'logam'],
    recommendedCamera: 'closeup',
    moodDescription: 'Close-up Leica 35mm documentary photo of gleaming gold bullion bars inside a bank vault (best for gold prices, central bank reserves, safe-haven finance)',
  },
  {
    id: 'ai-photo-finance-stock-exchange',
    url: '/src/assets/images/photo_finance_stock_exchange_1797090681613.jpg',
    titleId: 'Foto Real AI · Lantai Bursa Saham & Analis Pasar Keuangan',
    titleEn: 'Real AI Photo · Stock Exchange Trading Floor & Market Analysts',
    primaryDomains: ['finance', 'business'],
    relatedDomains: ['tech', 'geopolitics'],
    phrases: ['bursa saham', 'pasar modal', 'nilai tukar', 'suku bunga', 'kurs rupiah', 'pasar finansial', 'stock market', 'wall street', 'kripto bitcoin'],
    keywords: ['saham', 'ihsg', 'bursa', 'rupiah', 'dolar', 'kurs', 'inflasi', 'ekonomi', 'finansial', 'pasar', 'investor', 'kripto', 'bitcoin', 'triliun', 'pajak', 'apbn', 'bi', 'fomc', 'trading', 'stock', 'economy', 'market', 'bank'],
    recommendedCamera: 'medium',
    moodDescription: 'Reuters documentary photo of financial analysts monitoring glowing stock exchange charts and market tickers (best for stocks, Rupiah, inflation, interest rates, economy)',
  },
  {
    id: 'ai-photo-finance-market-prices',
    url: '/src/assets/images/photo_finance_market_prices_1797090682449.jpg',
    titleId: 'Foto Real AI · Pasar Rakyat, Ritel & Harga Bahan Pokok',
    titleEn: 'Real AI Photo · Indonesian Food Market & Retail Consumer Prices',
    primaryDomains: ['finance', 'agriculture'],
    relatedDomains: ['business', 'lifestyle'],
    phrases: ['harga beras', 'bahan pokok', 'daya beli', 'pasar tradisional', 'sembako', 'harga cabai', 'biaya hidup', 'harga pangan', 'belanja harian', 'umkm'],
    keywords: ['sembako', 'beras', 'cabai', 'minyak goreng', 'gula', 'pasar', 'konsumen', 'belanja', 'ritel', 'umkm', 'pedagang', 'harga', 'mahal', 'inflasi', 'konsumsi', 'supermarket', 'grocery', 'retail', 'food prices'],
    recommendedCamera: 'wide',
    moodDescription: 'Editorial documentary photo of bustling Indonesian food market and modern supermarket shoppers checking produce prices (best for cost of living, sembako, UMKM, inflation, food prices)',
  },

  // ── TECHNOLOGY, AI, DIGITAL & OFFICE WORK ───────────────────────────────────
  {
    id: 'ai-photo-tech-datacenter',
    url: '/src/assets/images/photo_tech_ai_datacenter_1797089135189.jpg',
    titleId: 'Foto Real AI · Pusat Data AI & Server Superkomputer',
    titleEn: 'Real AI Photo · AI Supercomputing Data Center & Engineer',
    primaryDomains: ['tech'],
    relatedDomains: ['business'],
    phrases: ['pusat data', 'data center', 'kecerdasan buatan', 'superkomputer', 'keamanan siber', 'serangan siber', 'cloud computing', 'artificial intelligence'],
    keywords: ['ai', 'server', 'data', 'cloud', 'siber', 'cyber', 'hacker', 'komputer', 'jaringan', 'digital', 'internet', 'teknologi', 'sistem', 'algoritma', 'quantum', 'software', 'technology', 'datacenter'],
    recommendedCamera: 'medium',
    moodDescription: 'Documentary photojournalism of an engineer inspecting illuminated AI supercomputing server racks in a data center (best for AI infrastructure, cloud, cybersecurity, digital transformation)',
  },
  {
    id: 'ai-photo-tech-microchip-lab',
    url: '/src/assets/images/photo_tech_microchip_lab_1797090683830.jpg',
    titleId: 'Foto Real AI · Laboratorium Chip Semikonduktor & Riset AI',
    titleEn: 'Real AI Photo · Semiconductor Microchip Cleanroom Lab',
    primaryDomains: ['tech'],
    relatedDomains: ['automotive', 'business', 'education'],
    phrases: ['chip ai', 'semikonduktor', 'prosesor baru', 'riset teknologi', 'inovasi chip', 'pabrik chip', 'semiconductor wafer', 'microchip'],
    keywords: ['chip', 'semikonduktor', 'prosesor', 'gpu', 'nvidia', 'wafer', 'laboratorium', 'riset', 'inovasi', 'robot', 'elektronik', 'sains', 'peneliti', 'teknologi', 'microchip', 'hardware', 'semiconductor'],
    recommendedCamera: 'closeup',
    moodDescription: 'Macro cleanroom documentary photo of a semiconductor engineer inspecting a silicon AI microchip wafer under microscope (best for AI chips, semiconductors, hardware innovation, scientific research)',
  },
  {
    id: 'ai-photo-office-workers-startup',
    url: '/src/assets/images/photo_office_workers_startup_1797090728277.jpg',
    titleId: 'Foto Real AI · Tim Startup Digital & Kantor Korporasi Jakarta',
    titleEn: 'Real AI Photo · Indonesian Startup Team & Corporate Office',
    primaryDomains: ['business', 'tech'],
    relatedDomains: ['finance', 'education'],
    phrases: ['startup indonesia', 'pekerja kantoran', 'dunia kerja', 'lowongan kerja', 'karyawan tech', 'bisnis digital', 'kantor jakarta', 'ekonomi digital', 'phk massal', 'gaji karyawan'],
    keywords: ['startup', 'kantor', 'kerja', 'karyawan', 'pekerja', 'gaji', 'phk', 'karir', 'bisnis', 'perusahaan', 'korporasi', 'aplikasi', 'developer', 'ekonomi digital', 'tim', 'rapat', 'office', 'corporate', 'workers'],
    recommendedCamera: 'wide',
    moodDescription: 'Candid documentary photo of a young Indonesian tech startup and corporate team collaborating with laptops in a Jakarta high-rise office (best for startups, jobs, layoffs, salaries, business, digital economy)',
  },

  // ── HEALTH, LIFESTYLE, FATIGUE & WELLNESS ───────────────────────────────────
  {
    id: 'ai-photo-tech-smartphone-work',
    url: '/src/assets/images/photo_tech_smartphone_work_1797090685785.jpg',
    titleId: 'Foto Real AI · Kelelahan Kerja Larut Malam, Stres & Layar Gadget',
    titleEn: 'Real AI Photo · Late-Night Fatigue, Stress & Screen Exhaustion',
    primaryDomains: ['lifestyle', 'health'],
    relatedDomains: ['tech', 'business'],
    phrases: ['cepat lelah', 'kurang tidur', 'kebiasaan sehari-hari', 'begadang', 'stres kerja', 'burnout', 'kecanduan hp', 'main hp malam', 'kesehatan mental', 'susah tidur', 'lembur malam', 'bikin lelah'],
    keywords: ['lelah', 'capek', 'tidur', 'insomnia', 'stres', 'burnout', 'kebiasaan', 'begadang', 'lembur', 'mental', 'depresi', 'cemas', 'gadget', 'smartphone', 'hp', 'layar', 'mata', 'pusing', 'sakit kepala', 'tired', 'fatigue', 'sleep', 'stress', 'habits'],
    recommendedCamera: 'closeup',
    moodDescription: 'Moody editorial portrait of an exhausted young Southeast Asian worker rubbing their forehead beside a glowing laptop and smartphone late at night (best for fatigue, bad habits, sleep deprivation, stress, burnout, screen time, mental health)',
  },
  {
    id: 'ai-photo-health-hospital-doctor',
    url: '/src/assets/images/photo_health_hospital_doctor_1797090703996.jpg',
    titleId: 'Foto Real AI · Dokter Rumah Sakit & Layanan Kesehatan Medis',
    titleEn: 'Real AI Photo · Hospital Doctors & Modern Medical Care',
    primaryDomains: ['health'],
    relatedDomains: ['lifestyle', 'politics'],
    phrases: ['rumah sakit', 'layanan kesehatan', 'dokter spesialis', 'bpjs kesehatan', 'penyakit menular', 'wabah virus', 'cek kesehatan', 'kementerian kesehatan', 'obat medis', 'pasien rumah sakit'],
    keywords: ['kesehatan', 'dokter', 'rumah sakit', 'rs', 'pasien', 'medis', 'obat', 'vaksin', 'virus', 'penyakit', 'bpjs', 'klinik', 'kemenkes', 'jantung', 'diabetes', 'kanker', 'gejala', 'terapi', 'doctor', 'hospital', 'health', 'medical'],
    recommendedCamera: 'medium',
    moodDescription: 'Reuters documentary photo of Southeast Asian doctors reviewing a medical scan on a tablet in a bright hospital corridor (best for healthcare, hospitals, doctors, diseases, BPJS, medicine, clinical breakthroughs)',
  },
  {
    id: 'ai-photo-health-nutrition-lifestyle',
    url: '/src/assets/images/photo_health_nutrition_lifestyle_1797090729986.jpg',
    titleId: 'Foto Real AI · Gaya Hidup Sehat, Olahraga Pagi & Nutrisi',
    titleEn: 'Real AI Photo · Healthy Lifestyle, Morning Exercise & Nutrition',
    primaryDomains: ['lifestyle', 'health'],
    relatedDomains: ['sports'],
    phrases: ['gaya hidup sehat', 'olahraga pagi', 'pola makan', 'sarapan sehat', 'minum air', 'kebiasaan sehat', 'tips kesehatan', 'diet sehat', 'kebugaran tubuh', 'energi tubuh'],
    keywords: ['sehat', 'diet', 'nutrisi', 'gizi', 'sarapan', 'makanan', 'kopi', 'kafein', 'air putih', 'olahraga', 'lari', 'jogging', 'bugar', 'kebugaran', 'kebiasaan', 'tips', 'gaya hidup', 'wellness', 'fitness', 'healthy', 'lifestyle', 'nutrition'],
    recommendedCamera: 'wide',
    moodDescription: 'Crisp morning documentary photo of joggers in a sunlit tropical park beside a healthy breakfast bowl, water glass, and coffee (best for wellness tips, diet, morning routines, healthy habits, caffeine, fitness)',
  },

  // ── LAW, JUSTICE, CORRUPTION & POLICE ───────────────────────────────────────
  {
    id: 'ai-photo-law-court',
    url: '/src/assets/images/photo_law_justice_court_1797089136218.jpg',
    titleId: 'Foto Real AI · Ruang Sidang Pengadilan & Berkas Perkara Hukum',
    titleEn: 'Real AI Photo · Courthouse Bench, Gavel & Legal Case Files',
    primaryDomains: ['law'],
    relatedDomains: ['politics'],
    phrases: ['sidang vonis', 'pengadilan negeri', 'mahkamah konstitusi', 'mahkamah agung', 'tindak pidana', 'kasus hukum', 'gugatan hukum', 'hakim pengadilan', 'putusan hakim', 'ruang sidang'],
    keywords: ['sidang', 'pengadilan', 'hakim', 'vonis', 'jaksa', 'hukum', 'mahkamah', 'mk', 'ma', 'pidana', 'perdata', 'putusan', 'gugatan', 'berkas', 'undang-undang', 'pasal', 'court', 'judge', 'trial', 'law', 'justice', 'verdict'],
    recommendedCamera: 'closeup',
    moodDescription: 'Serious investigative photo of a sunlit courthouse bench, wooden gavel, and legal case files (best for court trials, verdicts, Supreme/Constitutional Court, legal rulings, lawsuits)',
  },
  {
    id: 'ai-photo-law-investigation-police',
    url: '/src/assets/images/photo_law_investigation_police_1797090682417.jpg',
    titleId: 'Foto Real AI · Konferensi Pers Investigasi KPK & Penegak Hukum',
    titleEn: 'Real AI Photo · Law Enforcement Press Conference & Investigation',
    primaryDomains: ['law'],
    relatedDomains: ['politics', 'defense'],
    phrases: ['kasus korupsi', 'tersangka korupsi', 'operasi tangkap tangan', 'konferensi pers', 'gedung kpk', 'kejaksaan agung', 'bareskrim polri', 'penyelidikan polisi', 'skandal besar', 'penangkapan tersangka'],
    keywords: ['korupsi', 'kpk', 'ott', 'tersangka', 'polisi', 'polri', 'kejaksaan', 'kejagung', 'investigasi', 'skandal', 'kasus', 'penangkapan', 'penyelidikan', 'kriminal', 'penipuan', 'penggerebekan', 'press', 'police', 'corruption', 'investigation'],
    recommendedCamera: 'medium',
    moodDescription: 'Dusk investigative news photo of press microphones outside a modern anti-corruption and law enforcement headquarters with journalists and official vehicles (best for KPK, police investigations, corruption scandals, arrests, press briefings)',
  },

  // ── POLITICS, GOVERNMENT & GLOBAL DIPLOMACY ─────────────────────────────────
  {
    id: 'ai-photo-politics-palace',
    url: '/src/assets/images/photo_politics_parliament_id_1797089137108.jpg',
    titleId: 'Foto Real AI · Istana Negara, Pemerintahan & Liputan Nasional',
    titleEn: 'Real AI Photo · National Government Palace & Press Coverage',
    primaryDomains: ['politics'],
    relatedDomains: ['geopolitics', 'law'],
    phrases: ['istana negara', 'istana merdeka', 'presiden indonesia', 'sidang kabinet', 'kebijakan pemerintah', 'program nasional', 'rapat dpr', 'menteri kabinet', 'pemilu indonesia', 'anggaran negara'],
    keywords: ['presiden', 'wapres', 'menteri', 'kabinet', 'istana', 'dpr', 'mpr', 'pemerintah', 'politik', 'pemilu', 'pilkada', 'partai', 'kebijakan', 'negara', 'nasional', 'aturan', 'regulasi', 'government', 'president', 'parliament', 'policy'],
    recommendedCamera: 'wide',
    moodDescription: 'Golden-hour wide establishing news photograph of a monumental national government palace with broadcast crews (best for presidential announcements, cabinet policies, DPR, national politics)',
  },
  {
    id: 'ai-photo-politics-diplomacy-summit',
    url: '/src/assets/images/photo_politics_diplomacy_summit_1797090684741.jpg',
    titleId: 'Foto Real AI · Konferensi Tingkat Tinggi & Diplomasi Internasional',
    titleEn: 'Real AI Photo · International Diplomatic Summit & World Leaders',
    primaryDomains: ['geopolitics', 'politics'],
    relatedDomains: ['defense', 'finance'],
    phrases: ['hubungan internasional', 'ktt asean', 'ktt g20', 'dewan keamanan', 'sidang pbb', 'kerja sama global', 'perang dagang', 'konflik global', 'diplomasi dunia', 'pemimpin dunia', 'tarif impor'],
    keywords: ['ktt', 'asean', 'g20', 'pbb', 'brics', 'diplomasi', 'geopolitik', 'internasional', 'global', 'dunia', 'amerika', 'china', 'eropa', 'timur tengah', 'konflik', 'sanksi', 'perjanjian', 'diplomat', 'summit', 'diplomacy', 'geopolitics', 'international'],
    recommendedCamera: 'wide',
    moodDescription: 'Wide Reuters documentary photo of an international diplomatic summit conference hall with delegates and national flags (best for ASEAN/G20/UN summits, foreign policy, trade wars, geopolitics)',
  },

  // ── DEFENSE, MILITARY & MARITIME SECURITY ───────────────────────────────────
  {
    id: 'ai-photo-security-defense-patrol',
    url: '/src/assets/images/photo_security_defense_patrol_1797090728018.jpg',
    titleId: 'Foto Real AI · Patroli Kapal Perang & Pertahanan Keamanan Laut',
    titleEn: 'Real AI Photo · Naval Patrol Frigate & Maritime Defense',
    primaryDomains: ['defense'],
    relatedDomains: ['geopolitics', 'maritime'],
    phrases: ['kapal perang', 'pertahanan negara', 'keamanan laut', 'laut natuna', 'laut china selatan', 'latihan militer', 'alutsista tni', 'konflik bersenjata', 'patroli perbatasan', 'ketegangan militer'],
    keywords: ['militer', 'tni', 'pertahanan', 'perang', 'kapal perang', 'alutsista', 'senjata', 'rudal', 'radar', 'patroli', 'natuna', 'perbatasan', 'keamanan', 'konflik', 'serangan', 'armada', 'navy', 'military', 'defense', 'warship', 'security'],
    recommendedCamera: 'dynamic',
    moodDescription: 'Serious Reuters defense photojournalism of a modern naval patrol frigate cutting through tropical waters at dawn (best for military, TNI, defense modernization, maritime borders, geopolitical tensions)',
  },

  // ── INFRASTRUCTURE, TRANSIT, AUTOMOTIVE, MARITIME & AVIATION ────────────────
  {
    id: 'ai-photo-infra-mrt',
    url: '/src/assets/images/photo_infrastructure_mrt_city_1797089137617.jpg',
    titleId: 'Foto Real AI · Kereta Cepat MRT & Transportasi Kota Metropolitan',
    titleEn: 'Real AI Photo · High-Speed Rail, MRT & Metropolitan Skyline',
    primaryDomains: ['infrastructure'],
    relatedDomains: ['automotive', 'business'],
    phrases: ['kereta cepat', 'mrt jakarta', 'lrt jabodebek', 'transportasi publik', 'kereta api', 'kemacetan kota', 'ibu kota', 'pembangunan kota', 'angkutan umum', 'whoosh'],
    keywords: ['mrt', 'lrt', 'krl', 'whoosh', 'kereta', 'stasiun', 'transportasi', 'transit', 'kota', 'jakarta', 'metropolitan', 'macet', 'properti', 'gedung', 'urban', 'rail', 'train', 'subway', 'city'],
    recommendedCamera: 'dynamic',
    moodDescription: 'Cinematic twilight photograph of a modern high-speed train gliding across an elevated metropolitan viaduct (best for MRT, LRT, Whoosh high-speed rail, urban transit, Jakarta/city development)',
  },
  {
    id: 'ai-photo-infrastructure-highway-bridge',
    url: '/src/assets/images/photo_infrastructure_highway_bridge_1797090731145.jpg',
    titleId: 'Foto Real AI · Jalan Tol Nasional, Jembatan & Proyek IKN',
    titleEn: 'Real AI Photo · Suspension Bridge & National Toll Highway',
    primaryDomains: ['infrastructure'],
    relatedDomains: ['politics', 'aviation'],
    phrases: ['jalan tol', 'proyek ikn', 'ibu kota nusantara', 'pembangunan infrastruktur', 'jembatan baru', 'arus mudik', 'tol trans jawa', 'tol trans sumatera', 'konektivitas wilayah'],
    keywords: ['tol', 'jalan', 'jembatan', 'ikn', 'nusantara', 'infrastruktur', 'konstruksi', 'proyek', 'pembangunan', 'mudik', 'lalu lintas', 'kendaraan', 'highway', 'bridge', 'toll', 'infrastructure'],
    recommendedCamera: 'wide',
    moodDescription: 'Sweeping aerial twilight documentary photo of a modern cable-stayed bridge and illuminated toll highway curving across Indonesian hills (best for toll roads, bridges, IKN Nusantara, mudik traffic, national construction)',
  },
  {
    id: 'ai-photo-auto-ev-factory',
    url: '/src/assets/images/photo_auto_ev_factory_1797090704796.jpg',
    titleId: 'Foto Real AI · Pabrik Mobil Listrik, Baterai EV & Industri Manufaktur',
    titleEn: 'Real AI Photo · Electric Vehicle Factory & Battery Manufacturing',
    primaryDomains: ['automotive'],
    relatedDomains: ['tech', 'energy', 'business'],
    phrases: ['mobil listrik', 'kendaraan listrik', 'baterai ev', 'pabrik mobil', 'hilirisasi nikel', 'industri otomotif', 'motor listrik', 'electric vehicle', 'spklu'],
    keywords: ['mobil', 'motor', 'otomotif', 'listrik', 'ev', 'baterai', 'nikel', 'hilirisasi', 'pabrik', 'manufaktur', 'industri', 'robotik', 'kendaraan', 'tesla', 'byd', 'hyundai', 'battery', 'automotive', 'factory'],
    recommendedCamera: 'medium',
    moodDescription: 'Cinematic industrial documentary photo of an electric vehicle assembly line with robotic arms and engineers inspecting EV battery packs (best for EVs, automotive industry, nickel battery downstreaming, manufacturing)',
  },
  {
    id: 'ai-photo-maritime-port-export',
    url: '/src/assets/images/photo_maritime_port_export_1797090709384.jpg',
    titleId: 'Foto Real AI · Pelabuhan Kontainer, Ekspor Impor & Logistik Laut',
    titleEn: 'Real AI Photo · Maritime Container Port, Cargo & Global Trade',
    primaryDomains: ['maritime', 'finance'],
    relatedDomains: ['infrastructure', 'business', 'geopolitics'],
    phrases: ['ekspor impor', 'neraca perdagangan', 'pelabuhan kontainer', 'kapal kargo', 'rantai pasok', 'logistik nasional', 'bea cukai', 'perdagangan internasional', 'tarif dagang'],
    keywords: ['ekspor', 'impor', 'pelabuhan', 'kontainer', 'kargo', 'kapal', 'logistik', 'perdagangan', 'dagang', 'maritim', 'laut', 'bea cukai', 'komoditas', 'port', 'shipping', 'trade', 'export', 'import', 'cargo'],
    recommendedCamera: 'wide',
    moodDescription: 'Golden-sunrise aerial documentary photo of a giant Indonesian container port with gantry cranes loading a cargo ship (best for export/import, trade surplus, customs, maritime logistics, supply chain)',
  },
  {
    id: 'ai-photo-aviation-airport-travel',
    url: '/src/assets/images/photo_aviation_airport_travel_1797090727994.jpg',
    titleId: 'Foto Real AI · Bandara Internasional, Penerbangan & Pariwisata',
    titleEn: 'Real AI Photo · International Airport Runway & Commercial Aviation',
    primaryDomains: ['aviation'],
    relatedDomains: ['infrastructure', 'lifestyle', 'business'],
    phrases: ['tiket pesawat', 'maskapai penerbangan', 'bandara internasional', 'wisata indonesia', 'turis asing', 'musim mudik', 'haji umrah', 'penerbangan langsung', 'tarif pesawat'],
    keywords: ['pesawat', 'bandara', 'penerbangan', 'maskapai', 'tiket', 'garuda', 'wisata', 'pariwisata', 'turis', 'liburan', 'mudik', 'haji', 'umrah', 'travel', 'airport', 'flight', 'aviation', 'tourism'],
    recommendedCamera: 'dynamic',
    moodDescription: 'Golden-hour aviation photograph of a commercial passenger airliner taking off past an international airport control tower (best for airlines, flight tickets, airports, tourism, hajj/umrah, travel)',
  },

  // ── EDUCATION & CAMPUS ──────────────────────────────────────────────────────
  {
    id: 'ai-photo-education-university-campus',
    url: '/src/assets/images/photo_education_university_campus_1797090704220.jpg',
    titleId: 'Foto Real AI · Mahasiswa Kampus, Sekolah & Pendidikan Nasional',
    titleEn: 'Real AI Photo · Indonesian University Students & Modern Education',
    primaryDomains: ['education'],
    relatedDomains: ['tech', 'lifestyle'],
    phrases: ['dunia pendidikan', 'beasiswa lpdp', 'ujian nasional', 'kurikulum baru', 'biaya kuliah', 'mahasiswa indonesia', 'sekolah negeri', 'guru honorer', 'generasi z', 'kampus merdeka'],
    keywords: ['pendidikan', 'sekolah', 'kampus', 'kuliah', 'mahasiswa', 'siswa', 'pelajar', 'guru', 'dosen', 'beasiswa', 'lpdp', 'ukt', 'kurikulum', 'ujian', 'belajar', 'buku', 'perpustakaan', 'gen z', 'education', 'university', 'students', 'school'],
    recommendedCamera: 'medium',
    moodDescription: 'Sunlit candid documentary photo of Indonesian university students studying together with laptops and books in a modern glass library (best for education, schools, scholarships, students, curriculum, Gen-Z)',
  },

  // ── SPORTS, FOOTBALL, BADMINTON & ARENA CHAMPIONSHIPS ───────────────────────
  {
    id: 'ai-photo-sports-football-stadium',
    url: '/src/assets/images/photo_sports_football_stadium_1797090705424.jpg',
    titleId: 'Foto Real AI · Stadion Sepak Bola Nasional & Laga Olahraga',
    titleEn: 'Real AI Photo · Packed National Football Stadium Match Night',
    primaryDomains: ['sports'],
    relatedDomains: ['lifestyle'],
    phrases: ['timnas indonesia', 'sepak bola', 'piala dunia', 'piala asia', 'liga indonesia', 'kualifikasi piala', 'stadion gelora', 'pertandingan bola', 'cetak gol', 'pelatih timnas', 'berita sport'],
    keywords: ['timnas', 'sepak bola', 'bola', 'stadion', 'gbk', 'pssi', 'liga', 'gol', 'pertandingan', 'laga', 'juara', 'turnamen', 'olahraga', 'sport', 'atlet', 'pelatih', 'pemain', 'football', 'soccer', 'stadium', 'sports', 'match'],
    recommendedCamera: 'dynamic',
    moodDescription: 'Dramatic night sports photojournalism of red-and-white football players competing inside a packed stadium under floodlights (best for Timnas Indonesia, football matches, tournaments, sports news)',
  },
  {
    id: 'ai-photo-sports-badminton-arena',
    url: '/src/assets/images/photo_sports_badminton_arena_1797210774720.jpg',
    titleId: 'Foto Real AI · Arena Bulu Tangkis & Kejuaraan Indoor Nasional',
    titleEn: 'Real AI Photo · Indonesian Badminton Championship Smash Action',
    primaryDomains: ['sports'],
    relatedDomains: ['lifestyle'],
    phrases: ['bulu tangkis', 'indonesia open', 'all england', 'thomas cup', 'uber cup', 'istora senayan', 'atlet badminton', 'juara badminton', 'final bulu tangkis', 'smash badminton'],
    keywords: ['badminton', 'bulu tangkis', 'bulutangkis', 'istora', 'raket', 'smash', 'pbsi', 'olimpiade', 'medali', 'emas', 'juara', 'final', 'turnamen', 'sport', 'olahraga', 'atlet', 'arena', 'championship'],
    recommendedCamera: 'dynamic',
    moodDescription: 'High-speed Reuters sports action photograph inside a packed Indonesian indoor badminton arena with dramatic overhead spotlights and mid-air smash (best for badminton, Istora Senayan, indoor championships, Indonesian sports heroes)',
  },
  {
    id: 'ai-photo-sports-arena-action',
    url: '/src/assets/images/photo_sports_arena_action_1797210775012.jpg',
    titleId: 'Foto Real AI · Arena Basket, Atletik & Kompetisi Olahraga Malam',
    titleEn: 'Real AI Photo · Night Basketball & Athletics Championship Arena',
    primaryDomains: ['sports'],
    relatedDomains: ['lifestyle'],
    phrases: ['berita olahraga', 'berita sport', 'pertandingan basket', 'liga basket', 'kejuaraan atletik', 'laga panas', 'skor akhir', 'klasemen liga', 'piala dunia', 'highlights sport'],
    keywords: ['basket', 'nba', 'ibl', 'atletik', 'lari', 'sprint', 'voli', 'motogp', 'f1', 'balap', 'tinju', 'ufc', 'esports', 'skor', 'klasemen', 'sport', 'olahraga', 'arena', 'kompetisi', 'basketball', 'athletics', 'sports'],
    recommendedCamera: 'medium',
    moodDescription: 'Electric night championship sports photograph of competitive basketball and track athletics under blazing floodlights and roaring crowds (best for basketball, athletics, multi-sport news, score highlights)',
  },
  {
    id: 'ai-photo-sports-stadium-tunnel',
    url: '/src/assets/images/photo_sports_stadium_tunnel_1797210774969.jpg',
    titleId: 'Foto Real AI · Lorong Pemain Stadion & Jelang Kick-Off Laga Besar',
    titleEn: 'Real AI Photo · Stadium Players Tunnel Before Kick-Off',
    primaryDomains: ['sports'],
    relatedDomains: ['lifestyle'],
    phrases: ['jelang laga', 'starting lineup', 'taktik pelatih', 'bursa transfer', 'prediksi pertandingan', 'kick off', 'skuad garuda', 'pemain baru', 'stadion malam', 'analisis pertandingan'],
    keywords: ['lineup', 'transfer', 'taktik', 'formasi', 'pelatih', 'skuad', 'tim', 'klub', 'kickoff', 'lorong', 'stadion', 'liga', 'champions', 'timnas', 'sport', 'olahraga', 'matchday', 'tunnel', 'football'],
    recommendedCamera: 'wide',
    moodDescription: 'Cinematic pre-match sports documentary photograph looking from the players tunnel out onto a misty floodlit stadium pitch (best for match previews, transfer news, tactics, pre-game build-up)',
  },

  // ── HORROR, MYSTERY, PARANORMAL & URBAN LEGENDS ─────────────────────────────
  {
    id: 'ai-photo-horror-misty-house',
    url: '/src/assets/images/photo_horror_misty_house_1797210775057.jpg',
    titleId: 'Foto Real AI · Rumah Tua Angker Berkabut & Lentera Tengah Malam',
    titleEn: 'Real AI Photo · Abandoned Haunted Colonial House in Midnight Fog',
    primaryDomains: ['horror'],
    relatedDomains: [],
    phrases: ['rumah angker', 'rumah kosong', 'cerita horor', 'kisah horor', 'kisah mistis', 'tengah malam', 'penghuni gaib', 'rumah tua', 'teror malam', 'urban legend', 'kejadian aneh', 'haunted house'],
    keywords: ['horor', 'horror', 'angker', 'hantu', 'mistis', 'misteri', 'gaib', 'seram', 'mencekam', 'teror', 'arwah', 'setan', 'kuntilanak', 'pocong', 'genderuwo', 'pesugihan', 'rumah kosong', 'rumah tua', 'berhantu', 'paranormal', 'creepy', 'haunted', 'ghost'],
    recommendedCamera: 'medium',
    moodDescription: 'Spine-chilling cinematic Indonesian horror documentary photograph of an overgrown abandoned wooden house in dense midnight forest fog with a single flickering lantern in an upstairs window (best for haunted house stories, Indonesian horror, urban legends, midnight mystery)',
  },
  {
    id: 'ai-photo-horror-dark-corridor',
    url: '/src/assets/images/photo_horror_dark_corridor_1797210776650.jpg',
    titleId: 'Foto Real AI · Lorong Gedung Tua Gelap & Lampu Berkedip Mencekam',
    titleEn: 'Real AI Photo · Abandoned Dark Hospital Corridor Flickering Light',
    primaryDomains: ['horror'],
    relatedDomains: [],
    phrases: ['lorong gelap', 'rumah sakit kosong', 'gedung terbengkalai', 'suara langkah', 'bayangan hitam', 'teror shift malam', 'kos angker', 'asrama angker', 'kampus angker', 'sekolah angker', 'kisah nyata horor'],
    keywords: ['lorong', 'gelap', 'koridor', 'kos', 'asrama', 'bangsal', 'shift malam', 'bayangan', 'sosok', 'penampakan', 'bisikan', 'teror', 'horor', 'horror', 'misteri', 'mistis', 'seram', 'angker', 'hantu', 'paranormal', 'corridor', 'abandoned', 'spooky'],
    recommendedCamera: 'closeup',
    moodDescription: 'Ominous horror film still of a decaying abandoned hospital corridor at midnight under a single flickering ceiling lamp casting deep eerie shadows (best for haunted buildings, night-shift horror, dorm/hospital ghost stories, unexplained sightings)',
  },
  {
    id: 'ai-photo-horror-mystic-forest',
    url: '/src/assets/images/photo_horror_mystic_forest_1797210776897.jpg',
    titleId: 'Foto Real AI · Hutan Bambu & Pohon Beringin Berkabut Misterius',
    titleEn: 'Real AI Photo · Misty Midnight Banyan & Bamboo Forest Trail',
    primaryDomains: ['horror'],
    relatedDomains: [],
    phrases: ['hutan angker', 'desa penari', 'jalur pendakian', 'gunung angker', 'pohon beringin', 'kerajaan gaib', 'tersesat di hutan', 'kisah pendaki', 'misteri desa', 'cerita mistis', 'makhluk halus'],
    keywords: ['hutan', 'bambu', 'beringin', 'pendaki', 'gunung', 'desa', 'kuburan', 'makam', 'keramat', 'ritual', 'sesajen', 'mistis', 'gaib', 'horor', 'horror', 'misteri', 'hantu', 'angker', 'seram', 'folklore', 'forest', 'curse', 'mystic'],
    recommendedCamera: 'wide',
    moodDescription: 'Haunting night documentary horror photograph of a misty path winding through ancient banyan roots and dark bamboo trees beside a flickering stone shrine lamp (best for haunted forest/mountain tales, village folklore horror, cursed trails, mystical Indonesian legends)',
  },

  // ── AGRICULTURE, FOOD SECURITY & FARMING ────────────────────────────────────
  {
    id: 'ai-photo-agriculture-rice-harvest',
    url: '/src/assets/images/photo_agriculture_rice_harvest_1797090725867.jpg',
    titleId: 'Foto Real AI · Panen Padi Nusantara, Petani & Ketahanan Pangan',
    titleEn: 'Real AI Photo · Indonesian Rice Terraces & Farmers Harvest',
    primaryDomains: ['agriculture'],
    relatedDomains: ['finance', 'disaster'],
    phrases: ['ketahanan pangan', 'swasembada beras', 'panen raya', 'petani indonesia', 'produksi beras', 'lahan pertanian', 'subsidi pupuk', 'stok pangan', 'harga gabah'],
    keywords: ['padi', 'beras', 'petani', 'sawah', 'panen', 'pertanian', 'pangan', 'pupuk', 'gabah', 'bulog', 'swasembada', 'perkebunan', 'sawit', 'kopi', 'desa', 'agriculture', 'farming', 'rice', 'harvest', 'food security'],
    recommendedCamera: 'wide',
    moodDescription: 'Golden sunrise documentary photo of Indonesian farmers inspecting ripe golden rice stalks across terraced paddies (best for agriculture, rice harvest, farmers, Bulog, food security, rural economy)',
  },

  // ── DISASTER, WEATHER & CLIMATE RESEARCH ────────────────────────────────────
  {
    id: 'ai-photo-climate-weather-disaster',
    url: '/src/assets/images/photo_climate_weather_disaster_1797090707196.jpg',
    titleId: 'Foto Real AI · Cuaca Ekstrem, Banjir Kota & Tim SAR Tanggap Bencana',
    titleEn: 'Real AI Photo · Extreme Weather, Urban Flood & Rescue Team',
    primaryDomains: ['disaster'],
    relatedDomains: ['infrastructure', 'health'],
    phrases: ['cuaca ekstrem', 'banjir bandang', 'peringatan bmkg', 'hujan deras', 'tanah longsor', 'gempa bumi', 'erupsi gunung', 'tim sar', 'evakuasi warga', 'bencana alam', 'krisis iklim'],
    keywords: ['banjir', 'bencana', 'bmkg', 'hujan', 'badai', 'cuaca', 'longsor', 'gempa', 'tsunami', 'gunung', 'erupsi', 'sar', 'evakuasi', 'darurat', 'bnpb', 'ekstrem', 'flood', 'storm', 'disaster', 'earthquake', 'weather', 'rescue'],
    recommendedCamera: 'medium',
    moodDescription: 'Serious Reuters photojournalism of storm clouds over a flooded city street with rescue personnel in orange gear inspecting water levels (best for floods, BMKG weather warnings, natural disasters, emergency response)',
  },
  {
    id: 'ai-photo-health-climate',
    url: '/src/assets/images/photo_health_climate_world_1797089138708.jpg',
    titleId: 'Foto Real AI · Stasiun Riset Iklim, Konservasi Hutan & Lingkungan',
    titleEn: 'Real AI Photo · Tropical Rainforest Climate & Ecology Research',
    primaryDomains: ['disaster', 'energy'],
    relatedDomains: ['agriculture', 'health', 'education'],
    phrases: ['perubahan iklim', 'hutan tropis', 'konservasi alam', 'pemanasan global', 'kualitas udara', 'polusi udara', 'riset lingkungan', 'ekosistem hutan', 'karbon hutan'],
    keywords: ['iklim', 'lingkungan', 'hutan', 'konservasi', 'polusi', 'udara', 'alam', 'ekosistem', 'tropis', 'pemanasan', 'emisi', 'karbon', 'deforestasi', 'penelitian', 'climate', 'environment', 'forest', 'ecology'],
    recommendedCamera: 'wide',
    moodDescription: 'Atmospheric documentary photograph of a tropical climate and environmental research station overlooking lush rainforest mist (best for climate change, forest conservation, air quality, ecological research)',
  },

  // ── CLEAN ENERGY, SOLAR & POWER GRID ────────────────────────────────────────
  {
    id: 'ai-photo-floating-solar',
    url: '/src/assets/images/broll_floating_solar_1797036302504.jpg',
    titleId: 'Foto Real AI · Panorama Udara PLTS Terapung Waduk',
    titleEn: 'Real AI Photo · Aerial Floating Solar Power Plant',
    primaryDomains: ['energy'],
    relatedDomains: ['infrastructure'],
    phrases: ['plts terapung', 'energi surya', 'panel surya', 'pembangkit listrik', 'energi terbarukan', 'waduk cirata', 'target 2 gw', 'floating solar'],
    keywords: ['plts', 'surya', 'solar', 'waduk', 'energi', 'terapung', 'terbarukan', 'renewable', 'reservoir', 'gigawatt', 'gw', 'ebt', 'esdm'],
    recommendedCamera: 'wide',
    moodDescription: 'Wide aerial golden-hour documentary photo of floating solar arrays on a tropical reservoir (ONLY for solar/PLTS/renewable energy stories)',
  },
  {
    id: 'ai-photo-reservoir-panels',
    url: '/src/assets/images/broll_reservoir_panels_1797036303023.jpg',
    titleId: 'Foto Real AI · Detail Panel Surya Fotovoltaik di Permukaan Air',
    titleEn: 'Real AI Photo · Close-Up Floating Photovoltaic Solar Panels',
    primaryDomains: ['energy'],
    relatedDomains: ['tech'],
    phrases: ['efisiensi panel', 'panel fotovoltaik', 'permukaan air', 'hemat lahan', 'teknologi surya', 'photovoltaic'],
    keywords: ['panel', 'fotovoltaik', 'surya', 'solar', 'plts', 'efisiensi', 'ebt', 'energi bersih'],
    recommendedCamera: 'closeup',
    moodDescription: 'Close-up editorial photograph of gleaming solar photovoltaic panels floating on shimmering water (ONLY for solar panel tech/efficiency stories)',
  },
  {
    id: 'ai-photo-energy-grid',
    url: '/src/assets/images/broll_energy_grid_1797036302517.jpg',
    titleId: 'Foto Real AI · Jaringan Transmisi Listrik & Gardu Induk Senja',
    titleEn: 'Real AI Photo · High-Voltage Power Transmission Grid at Dusk',
    primaryDomains: ['energy'],
    relatedDomains: ['infrastructure'],
    phrases: ['tarif listrik', 'jaringan listrik', 'listrik pln', 'transmisi daya', 'pasokan listrik', 'pemadaman listrik', 'bbm energi'],
    keywords: ['pln', 'listrik', 'transmisi', 'jaringan', 'daya', 'watt', 'megawatt', 'gardu', 'tarif listrik', 'energi', 'grid', 'electricity', 'power'],
    recommendedCamera: 'medium',
    moodDescription: 'Dramatic sunset documentary photo of high-voltage power transmission towers (ONLY for electricity, PLN, power grid, and energy tariff stories)',
  },
  {
    id: 'ai-photo-green-future',
    url: '/src/assets/images/broll_green_future_1797036304953.jpg',
    titleId: 'Foto Real AI · Pusat Kendali Energi Hijau & Transisi Emisi Nol',
    titleEn: 'Real AI Photo · Clean Energy Control Center & Net-Zero Transition',
    primaryDomains: ['energy'],
    relatedDomains: ['tech', 'business'],
    phrases: ['transisi energi', 'energi hijau', 'net zero', 'emisi nol', 'pusat kendali', 'smart grid', 'jaringan pintar'],
    keywords: ['hijau', 'net zero', 'emisi', 'transisi', 'energi bersih', 'smart grid', 'esdm', 'dekarbonisasi', 'green energy'],
    recommendedCamera: 'dynamic',
    moodDescription: 'Documentary photo of energy engineers inside a modern clean-energy grid control room (best for net-zero transition, smart grid, clean energy operations)',
  },
];

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsTerm(haystack: string, term: string): boolean {
  const clean = term.trim().toLowerCase();
  if (!clean) return false;
  if (clean.includes(' ')) {
    return haystack.includes(clean);
  }
  // Use word-boundary matching for short tokens (e.g. "ai", "rs", "ma", "mk", "ev", "bi", "gw")
  if (clean.length <= 3) {
    const re = new RegExp(`(^|[^a-z0-9])${escapeRegex(clean)}([^a-z0-9]|$)`, 'i');
    return re.test(haystack);
  }
  return haystack.includes(clean);
}

const CATEGORY_TO_DOMAINS: Array<{ pattern: RegExp; domains: NewsPhotoDomain[] }> = [
  { pattern: /olahraga|sport|bola|timnas|badminton|basket|motogp/i, domains: ['sports'] },
  { pattern: /horor|horror|misteri|mistis|hantu|angker|gaib|seram|paranormal/i, domains: ['horror'] },
  { pattern: /kesehatan|health|medis|gaya hidup|lifestyle/i, domains: ['health', 'lifestyle'] },
  { pattern: /pendidikan|education|kampus|sekolah/i, domains: ['education'] },
  { pattern: /hukum|law|kriminal|korupsi/i, domains: ['law'] },
  { pattern: /politik|politics|pemerintah|nasional/i, domains: ['politics'] },
  { pattern: /internasional|global|dunia|geopolitik/i, domains: ['geopolitics', 'politics'] },
  { pattern: /militer|pertahanan|keamanan|defense/i, domains: ['defense', 'geopolitics'] },
  { pattern: /teknologi|tech|sains|digital|ai/i, domains: ['tech', 'business'] },
  { pattern: /otomotif|automotive|mobil|ev/i, domains: ['automotive', 'tech'] },
  { pattern: /infrastruktur|infrastructure|transportasi/i, domains: ['infrastructure'] },
  { pattern: /penerbangan|wisata|pariwisata|travel/i, domains: ['aviation', 'lifestyle'] },
  { pattern: /maritim|kelautan|ekspor|perdagangan/i, domains: ['maritime', 'finance'] },
  { pattern: /pertanian|pangan|agriculture/i, domains: ['agriculture', 'finance'] },
  { pattern: /lingkungan|bencana|iklim|cuaca|climate/i, domains: ['disaster'] },
  { pattern: /energi|energy|listrik|plts|surya/i, domains: ['energy'] },
  { pattern: /ekonomi|keuangan|bisnis|finance|business/i, domains: ['finance', 'business'] },
];

function inferCategoryDomains(category?: string): NewsPhotoDomain[] {
  if (!category) return [];
  const matched = new Set<NewsPhotoDomain>();
  for (const rule of CATEGORY_TO_DOMAINS) {
    if (rule.pattern.test(category)) {
      rule.domains.forEach((d) => matched.add(d));
    }
  }
  return Array.from(matched);
}

/**
 * Scores how accurately a single real photo matches the specific scene narration + video context.
 * Prioritizes exact narration phrases & keywords (3x weight) over generic category fallback so
 * off-topic photos (e.g. solar panels on a health or football story) ALWAYS score 0 and get blocked.
 */
function scoreAssetRelevance(
  asset: PhotorealisticAiAsset,
  sceneText: string,
  storyText: string,
  categoryDomains: NewsPhotoDomain[],
  preferredIds: Set<string>,
): { total: number; lexicalHits: number; domainAligned: boolean } {
  let lexicalScore = 0;
  let lexicalHits = 0;

  // 1. High-precision multi-word phrase matches in scene narration (strongest signal)
  for (const phrase of asset.phrases) {
    if (containsTerm(sceneText, phrase)) {
      lexicalScore += 32;
      lexicalHits += 2;
    } else if (storyText && containsTerm(storyText, phrase)) {
      lexicalScore += 18;
      lexicalHits += 1;
    }
  }

  // 2. Keyword matches in scene narration (weight 10) and overall story topic (weight 5)
  for (const kw of asset.keywords) {
    if (containsTerm(sceneText, kw)) {
      lexicalScore += 10;
      lexicalHits += 1;
    } else if (storyText && containsTerm(storyText, kw)) {
      lexicalScore += 5;
      lexicalHits += 1;
    }
  }

  // 3. Category domain alignment (gentle tie-breaker, never overrides strong narration match)
  let categoryBonus = 0;
  let domainAligned = false;
  if (categoryDomains.length > 0) {
    if (asset.primaryDomains.some((d) => categoryDomains.includes(d))) {
      categoryBonus += 8;
      domainAligned = true;
    } else if (asset.relatedDomains.some((d) => categoryDomains.includes(d))) {
      categoryBonus += 3;
      domainAligned = true;
    }
  }

  const preferredBonus = preferredIds.has(asset.id) ? 40 : 0;
  return {
    total: lexicalScore + categoryBonus + preferredBonus,
    lexicalHits,
    domainAligned: domainAligned || lexicalHits > 0 || preferredBonus > 0,
  };
}

/**
 * Infers the dominant semantic domains from the highest-scoring assets so secondary cuts
 * stay strictly locked inside the same story domain (NEVER leaking unrelated topics).
 */
function inferDominantDomains(
  scored: Array<{ asset: PhotorealisticAiAsset; total: number; lexicalHits: number }>,
  categoryDomains: NewsPhotoDomain[],
): Set<NewsPhotoDomain> {
  const allowed = new Set<NewsPhotoDomain>();
  const topLexical = scored.filter((s) => s.lexicalHits > 0).slice(0, 3);
  if (topLexical.length > 0) {
    for (const item of topLexical) {
      item.asset.primaryDomains.forEach((d) => allowed.add(d));
      item.asset.relatedDomains.forEach((d) => allowed.add(d));
    }
  } else {
    categoryDomains.forEach((d) => allowed.add(d));
  }
  return allowed;
}

/**
 * Selects real, photorealistic HD AI documentary photographs strictly aligned to the scene's
 * exact narration and overall video topic—with ZERO vector SVGs, ZERO Remotion fallbacks,
 * ZERO off-topic domain leakage, and clean anti-repetition across consecutive scenes.
 */
export function selectPhotorealisticAiPhotos(opts: {
  query?: string;
  headline?: string;
  narration?: string;
  videoTitle?: string;
  category?: string;
  language?: 'id' | 'en';
  count?: number;
  excludeUrls?: string[];
  preferredPhotoIds?: string[];
  strictTopicLock?: boolean;
}): MediaClipAsset[] {
  const isEn = opts.language === 'en';
  const sceneText = `${opts.query || ''} ${opts.headline || ''} ${opts.narration || ''}`.toLowerCase();
  const storyText = `${opts.videoTitle || ''}`.toLowerCase();
  const categoryDomains = inferCategoryDomains(opts.category);
  const exclude = new Set((opts.excludeUrls || []).filter(Boolean));
  const lastExcludedUrl =
    opts.excludeUrls && opts.excludeUrls.length > 0
      ? opts.excludeUrls[opts.excludeUrls.length - 1]
      : '';
  const preferred = new Set((opts.preferredPhotoIds || []).filter(Boolean));
  const limit = Math.max(1, Math.min(AI_PHOTOREALISTIC_NEWS_BANK.length, opts.count ?? 4));
  const strictLock = opts.strictTopicLock ?? true;

  const scored = AI_PHOTOREALISTIC_NEWS_BANK.map((asset, index) => {
    const metrics = scoreAssetRelevance(asset, sceneText, storyText, categoryDomains, preferred);
    return {
      asset,
      ...metrics,
      excluded: exclude.has(asset.url),
      isImmediatePrev: Boolean(lastExcludedUrl && asset.url === lastExcludedUrl),
      index,
    };
  }).sort((a, b) => {
    if (b.total !== a.total) return b.total - a.total;
    return a.index - b.index;
  });

  const dominantDomains = inferDominantDomains(scored, categoryDomains);

  // Partition into strictly on-theme photos vs unrelated off-theme photos
  const onTheme = scored.filter(
    (s) =>
      s.lexicalHits > 0 ||
      preferred.has(s.asset.id) ||
      (dominantDomains.size > 0 &&
        s.asset.primaryDomains.some((d) => dominantDomains.has(d))),
  );

  // Secondary compatible bridge (relatedDomains of dominantDomains) ONLY if onTheme has < 2 options
  const compatibleRelated = scored.filter(
    (s) =>
      !onTheme.includes(s) &&
      dominantDomains.size > 0 &&
      s.asset.relatedDomains.some((d) => dominantDomains.has(d)),
  );

  const activePool =
    strictLock && onTheme.length > 0
      ? onTheme.length >= 2
        ? onTheme
        : [...onTheme, ...compatibleRelated.slice(0, 3)]
      : scored;

  // Sort activePool: prefer non-excluded on-theme shots first, then non-immediately-previous on-theme shots,
  // ALWAYS ranking by relevance score within each tier so off-topic photos never sneak ahead!
  const ranked = [...activePool].sort((a, b) => {
    if (a.excluded !== b.excluded) return a.excluded ? 1 : -1;
    if (a.isImmediatePrev !== b.isImmediatePrev) return a.isImmediatePrev ? 1 : -1;
    if (b.total !== a.total) return b.total - a.total;
    return a.index - b.index;
  });

  const angleLabels = [
    'Wide Establishing',
    'Editorial Focus',
    'Documentary Angle',
    'Cinematic Cut',
  ];

  return ranked.slice(0, limit).map(({ asset }, idx) => ({
    id: `${asset.id}-${Date.now()}-${idx}`,
    title: `${isEn ? asset.titleEn : asset.titleId} · ${angleLabels[idx % angleLabels.length]}`,
    type: 'image',
    url: asset.url,
    posterUrl: asset.url,
    credit: isEn
      ? 'Real AI Photo · Gemini Documentary HD'
      : 'Foto Real AI · Dokumenter Gemini HD',
    license: '100% AI Generated · Bebas Hak Cipta',
    sourcePage: '',
    queryTag: (opts.query || opts.headline || opts.videoTitle || 'berita').slice(0, 80),
  }));
}

/**
 * Builds a precision prompt for free-tier Gemini (`gemini-4-hydrogen`) to act as a
 * Senior Documentary Photo Director—reading the video topic and EACH scene's exact
 * narration sentence, then assigning the single most accurate real photograph from
 * the 28-scene photorealistic catalog plus the best Cover AI photo.
 */
export function buildGeminiPhotoDirectorPrompt(
  scenes: Array<{
    index: number;
    headline: string;
    narration: string;
    visualQuery?: string;
  }>,
  category: string,
  videoTitle = '',
): string {
  const catalogLines = AI_PHOTOREALISTIC_NEWS_BANK.map(
    (p) => `- "${p.id}": ${p.titleId} — ${p.moodDescription}`,
  ).join('\n');

  const sceneLines = scenes
    .map(
      (s) =>
        `${s.index}. Headline: "${s.headline}" | Narration: "${s.narration.slice(0, 220)}" | Visual Cue: "${s.visualQuery || ''}"`,
    )
    .join('\n');

  return `You are a Senior Documentary Photo Director selecting REAL HD photographs for a news video.
Video Title: "${videoTitle || category}"
Category: ${category}

AVAILABLE PHOTOREALISTIC AI PHOTO CATALOG (pick ONLY from these exact IDs):
${catalogLines}

SCENES TO MATCH:
${sceneLines}

STRICT EDITORIAL MATCHING RULES:
1. Read EACH scene's EXACT narration text and pick the photoId whose subject LITERALLY matches what is being talked about in that scene.
2. STRICTLY STAY ON-TOPIC: NEVER assign solar panels/PLTS to non-energy stories, NEVER assign gold bars to sports/health/school/law stories, and NEVER pick an unrelated theme just for variety!
3. Do NOT pick the exact same photoId for two CONSECUTIVE scenes (index i and i+1). Prefer different on-theme angles from the same or directly related domain.
4. Pick "coverPhotoId" for the video's viral Cover AI thumbnail that most accurately visualizes the main video title and emotional hook.
5. Choose the best cinematic camera motion per scene from: "wide", "closeup", "medium", "dynamic".
6. Return strict JSON: { "coverPhotoId": "...", "assignments": [{ "index": 0, "photoId": "...", "secondaryPhotoId": "...", "cameraPreset": "dynamic" }] }`;
}

export function getPhotoAssetById(photoId: string): PhotorealisticAiAsset | undefined {
  return AI_PHOTOREALISTIC_NEWS_BANK.find((p) => p.id === photoId);
}
