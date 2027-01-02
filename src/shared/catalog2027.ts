// src/shared/catalog2027.ts
// Százszorszép Kozmetika Mórahalom — Hivatalos 2027-es árlista & csapat-katalógus

export interface CatalogCategoryDef {
  key: string;
  label: string;
}

export interface CatalogServiceDef {
  id: string;
  name: string;
  category: string;
  durationMin: number;
  price: number;
  pointsEligible: boolean;
  pointsRedeemable: boolean;
  exclusiveGroup: string | null;
  scheduleMode: 'regular' | 'specific_dates';
  description: string;
  staffIds: string[];
}

export const TEAM_PROFILES_2027 = [
  {
    id: 'reka',
    name: 'Sikó Réka',
    role: 'admin' as const,
    title: 'Kozmetikus mester',
    color: '#b89650',
    sortOrder: 1,
    defaultPin: '2026',
  },
  {
    id: 'csilla',
    name: 'Dr. Dézsi Csilla',
    role: 'staff' as const,
    title: 'Esztétikai orvos',
    color: '#4f7a65',
    sortOrder: 2,
    defaultPin: '1111',
  },
  {
    id: 'vivi',
    name: 'Papdi Vivien',
    role: 'staff' as const,
    title: 'Masszőr',
    color: '#7c6a9c',
    sortOrder: 3,
    defaultPin: '2222',
  },
];

export const CATALOG_CATEGORIES: CatalogCategoryDef[] = [
  { key: 'elmeny_relax', label: '1. Élmény- és relax kezelések' },
  { key: 'tisztito_bormegujito', label: '2. Tisztító és bőrmegújító kezelések' },
  { key: 'anti_aging', label: '3. Anti-aging és prémium kezelések' },
  { key: 'sminktetovalas', label: '4. Sminktetoválások' },
  { key: 'szempilla_szemoldok', label: '5. Szempilla lifting és szemöldök' },
  { key: 'szempillaepites', label: '6. Szempillaépítés és töltés' },
  { key: 'gyanta', label: '7. Gyantázás' },
  { key: 'yag_lezer', label: '8. YAG lézeres kezelések' },
  { key: 'lezer', label: '9. Dióda lézeres szőrtelenítés (pontmentes)' },
  { key: 'smink_egyeb', label: '10. Smink és egyéb szolgáltatások' },
  { key: 'esztetika', label: '11. Esztétikai kezelések (pontmentes)' },
  { key: 'test_ems', label: '12. EMSella és EMSculpt testkezelések' },
  { key: 'masszazs', label: '13. Masszázs (Papdi Vivien)' },
];

export function getCategoryLabel(categoryKey: string): string {
  return CATALOG_CATEGORIES.find((c) => c.key === categoryKey)?.label || categoryKey;
}

const cat =
  (category: string, defaults?: Partial<CatalogServiceDef>) =>
  (
    id: string,
    name: string,
    durationMin: number,
    price: number,
    opts?: Partial<CatalogServiceDef>
  ): CatalogServiceDef => ({
    id,
    name,
    category,
    durationMin,
    price,
    pointsEligible: opts?.pointsEligible ?? defaults?.pointsEligible ?? true,
    pointsRedeemable: opts?.pointsRedeemable ?? defaults?.pointsRedeemable ?? true,
    exclusiveGroup: opts?.exclusiveGroup ?? defaults?.exclusiveGroup ?? null,
    scheduleMode: opts?.scheduleMode ?? defaults?.scheduleMode ?? 'regular',
    description: opts?.description ?? defaults?.description ?? '',
    staffIds: opts?.staffIds ?? defaults?.staffIds ?? ['reka'],
  });

const c1 = cat('elmeny_relax');
const c2 = cat('tisztito_bormegujito');
const c3 = cat('anti_aging');
const c4 = cat('sminktetovalas');
const c5 = cat('szempilla_szemoldok');
const c6 = cat('szempillaepites');
const c7 = cat('gyanta');
const c8 = cat('yag_lezer');
const c10 = cat('smink_egyeb');
const c12 = cat('test_ems', { exclusiveGroup: 'ems_massage' });
const c13 = cat('masszazs', { exclusiveGroup: 'ems_massage', staffIds: ['vivi'] });

const diode = (id: string, areaName: string, durationMin: number, price: number): CatalogServiceDef =>
  cat('lezer', {
    pointsEligible: false,
    pointsRedeemable: false,
    scheduleMode: 'specific_dates',
    description: 'Elysion Pro dióda lézeres szőrtelenítés kijelölt napokon (pontmentes).',
    staffIds: ['reka'],
  })(id, `Dióda lézer: ${areaName}`, durationMin, price);

const aesthetic = cat('esztetika', {
  pointsEligible: false,
  pointsRedeemable: false,
  scheduleMode: 'specific_dates',
  description: 'Orvos-esztétikai kezelés Dr. Dézsi Csillánál kijelölt napokon (pontmentes).',
  staffIds: ['csilla'],
});

export const CATALOG_2027_SERVICES: CatalogServiceDef[] = [
  // 1. Élmény- és relax kezelések
  c1('szazszorszep-ritual', 'Százszorszép Relax – Simogató kezelés ultrahanggal', 60, 18000),
  c1('detox-arcnyirokmasszazs', 'Detox arcnyirokmasszázs', 45, 16500),
  c1('mesotica-hyaluron', 'Hyaluron Glow – Mesotica Hyaluron 3D', 60, 19500),
  c1('premium-bortaplalo-rituale', 'Prémium Bőrtápláló Rituálé (Mesotica Peptide)', 75, 22000),

  // 2. Tisztító és bőrmegújító kezelések
  c2('tini-kezeles', 'Tini kezelés', 60, 16500),
  c2('nagy-kezeles', 'Nagy kezelés', 90, 20500),
  c2('gyemantfejes-bormegujito', 'Gyémántfejes bőrmegújító kezelés', 45, 20500),
  c2('hydrascan-tini', 'HydraScan Pro+ AI Tini Hydofacial', 60, 31000),
  c2('hydrascan-detox', 'HydraScan Pro+ AI Detox & Balance Hydofacial', 60, 38500),

  // 3. Anti-aging és prémium kezelések
  c3('nano-soft-thesera', 'Nano Soft Thesera', 60, 33000),
  c3('thesera-lifting', 'Thesera lifting', 75, 44000),
  c3('dermapen-mezoterapia', 'Dermapen tűs mezoterápia', 60, 20500),
  c3('hollywood-thermage', 'Hollywood Thermage', 60, 25500),
  c3('plazma-kezeles', 'Plazma kezelés – területenként', 45, 33000),
  c3('hydrascan-hidratalo', 'HydraScan Pro+ AI Hidratáló Hydofacial', 60, 42000),
  c3('hydrascan-antiaging', 'HydraScan Pro+ AI Anti-Aging Hydofacial', 75, 44000),

  // 4. Sminktetoválások
  c4('soft-szemoldoktetovalas', 'Soft szemöldöktetoválás', 120, 66000),
  c4('microblading-szemoldok', 'Microblading szemöldöktetoválás', 120, 68500),
  c4('microblading-3d', 'Microblading 3D árnyékolással', 120, 71500),
  c4('felso-szemhej-tetovalas', 'Felső szemhéj tetoválás', 90, 55000),
  c4('also-szemhej-tetovalas', 'Alsó szemhéj tetoválás', 90, 55000),
  c4('fustos-szemhej-tetovalas', 'Füstös szemhéj tetoválás', 120, 77000),
  c4('ajak-tetovalas-felsatir', 'Ajak tetoválás – félsatír', 120, 77000),
  c4('ajak-tetovalas-teljes', 'Ajak tetoválás – teljes satír', 150, 88000),
  c4('szemoldoktetovalas-korrekcio', 'Szemöldöktetoválás korrekció', 60, 0, {
    pointsEligible: false,
    pointsRedeemable: false,
  }),

  // 5. Szempilla lifting és szemöldök
  c5('klasszikus-szempilla-lifting', 'Klasszikus szempilla lifting', 60, 15500),
  c5('koreai-szempilla-lifting', 'Koreai szempilla lifting', 60, 20000),
  c5('szemoldok-laminalas', 'Szemöldök laminálás', 45, 14500),
  c5('szemoldokfestes-formazas', 'Szemöldökfestés és formázás', 30, 5000),
  c5('szempilla-szemoldokfestes-formazas', 'Szempilla- és szemöldökfestés + formázás', 30, 7500),
  c5('szemoldokformazas', 'Szemöldökformázás', 15, 2500),
  c5('szempillafestes', 'Szempillafestés', 20, 3000),
  c5('szemoldokfestes', 'Szemöldökfestés', 20, 3000),
  c5('henna-szemoldok-tervezes', 'Henna szemöldök tervezés és festés', 45, 9000),
  c5('henna-szemoldokfestes-formazas', 'Henna szemöldökfestés és formázás', 30, 8000),

  // 6. Szempillaépítés és töltés
  c6('1d-szempillaepites', '1D szempillaépítés', 90, 19000),
  c6('volume-szempilla-toltes', 'Volume szempilla töltés', 120, 22000),
  c6('2-hetes-toltes', '2 hetes töltés', 60, 9000),
  c6('3-hetes-toltes', '3 hetes töltés', 75, 10000),
  c6('4-hetes-toltes', '4 hetes töltés', 90, 13500),

  // 7. Gyantázás
  c7('teljes-test-gyanta-noi', 'Teljes test gyanta – női', 90, 21000),
  c7('bajusz-gyanta', 'Bajusz gyanta', 15, 2500),
  c7('arc-gyanta', 'Arc gyanta', 15, 3000),
  c7('lab-gyanta-terdig', 'Láb gyanta – térdig', 30, 4000),
  c7('lab-gyanta-teljes', 'Láb gyanta – teljes láb', 45, 8000),
  c7('kar-gyanta', 'Kar gyanta', 20, 3500),
  c7('honalj-gyanta', 'Hónalj gyanta', 15, 3500),
  c7('mellkas-gyanta', 'Mellkas gyanta', 30, 8000),
  c7('hat-gyanta', 'Hát gyanta', 30, 8000),
  c7('fazon-gyanta', 'Fazon gyanta', 20, 4500),
  c7('teljes-intim-gyanta', 'Teljes intim gyanta', 30, 10000),
  c7('extra-fazon-gyanta', 'Extra fazon gyanta', 30, 8000),

  // 8. YAG lézeres kezelések
  c8('yag-koromgomba', 'YAG lézeres körömgomba-kezelés', 30, 18500),
  c8('yag-pigmentfolt', 'YAG lézeres pigmentfolt-eltávolítás', 30, 36500),
  c8('yag-anti-aging-arc', 'YAG lézer anti-aging kezelés – egész arc', 45, 31000),
  c8('carbon-peel-hat', 'Carbon Peel – hát', 45, 31000),
  c8('carbon-peel-arc-nyak-dekoltazs', 'Carbon Peel – arc, nyak és dekoltázs', 60, 36500),
  c8('carbon-peel-arc-nyak', 'Carbon Peel – arc és nyak', 45, 33000),
  c8('yag-tetovalas-eltavolitas', 'YAG lézeres tetoválás-eltávolítás', 30, 31000),
  c8('carbon-peel-arc', 'Carbon Peel – egész arc', 45, 31000),

  // 9. Dióda lézeres szőrtelenítés – változatlan árak (pontmentes)
  diode('dioda-honalj', 'Hónalj – nőknek', 15, 15000),
  diode('dioda-honalj-ferfi', 'Hónalj – férfiaknak', 15, 18000),
  diode('dioda-bikini-noi', 'Bikini – nőknek', 20, 15000),
  diode('dioda-teljes-intim-far-noi', 'Teljes intim + far – nőknek', 30, 30000),
  diode('dioda-far-noi', 'Far – nőknek', 20, 15000),
  diode('dioda-far-ferfi', 'Far – férfiaknak', 20, 20000),
  diode('dioda-labszar-noi', 'Lábszár – nőknek', 30, 35000),
  diode('dioda-labszar-ferfi', 'Lábszár – férfiaknak', 35, 45000),
  diode('dioda-comb-noi', 'Comb – nőknek', 35, 45000),
  diode('dioda-comb-ferfi', 'Comb – férfiaknak', 40, 55000),
  diode('dioda-teljes-lab', 'Teljes láb – nőknek', 60, 70000),
  diode('dioda-teljes-lab-ferfi', 'Teljes láb – férfiaknak', 60, 85000),
  diode('dioda-mellkas-noi', 'Mellkas – nőknek', 20, 17000),
  diode('dioda-mellkas-ferfi', 'Mellkas – férfiaknak', 30, 35000),
  diode('dioda-has-noi', 'Has – nőknek', 20, 15000),
  diode('dioda-has-ferfi', 'Has – férfiaknak', 25, 25000),
  diode('dioda-hat-noi', 'Hát – nőknek', 25, 18000),
  diode('dioda-hat-ferfi', 'Hát – férfiaknak', 30, 25000),
  diode('dioda-mellbimbo-noi', 'Mellbimbó körül – nőknek', 15, 10000),
  diode('dioda-mellbimbo-ferfi', 'Mellbimbó körül – férfiaknak', 15, 15000),
  diode('dioda-bajusz-noi', 'Bajusz – nőknek', 15, 11000),
  diode('dioda-bajusz-ferfi', 'Bajusz – férfiaknak', 15, 15000),
  diode('dioda-all-noi', 'Áll – nőknek', 15, 10000),
  diode('dioda-all-ferfi', 'Áll – férfiaknak', 15, 15000),
  diode('dioda-pajesz-noi', 'Pajesz – nőknek', 15, 15000),
  diode('dioda-pajesz-ferfi', 'Pajesz – férfiaknak', 15, 18000),
  diode('dioda-teljes-arc-noi', 'Teljes arc – nőknek', 25, 30000),
  diode('dioda-teljes-arc-ferfi', 'Teljes arc – férfiaknak', 30, 40000),
  diode('dioda-nyak-noi', 'Nyak elől és hátul – nőknek', 20, 20000),
  diode('dioda-nyak-ferfi', 'Nyak elől és hátul – férfiaknak', 25, 28000),
  diode('dioda-alkar-noi', 'Alkar – nőknek', 20, 20000),
  diode('dioda-alkar-ferfi', 'Alkar – férfiaknak', 25, 25000),
  diode('dioda-felkar-noi', 'Felkar – nőknek', 20, 18000),
  diode('dioda-felkar-ferfi', 'Felkar – férfiaknak', 25, 20000),
  diode('dioda-ujjak-noi', 'Ujjak és kézfejek – nőknek', 15, 10000),
  diode('dioda-ujjak-ferfi', 'Ujjak és kézfejek – férfiaknak', 15, 14000),
  diode('dioda-teljes-kar-noi', 'Teljes kar – nőknek', 35, 35000),
  diode('dioda-teljes-kar-ferfi', 'Teljes kar – férfiaknak', 40, 45000),

  // 10. Smink és egyéb szolgáltatások
  c10('menyasszonyi-smink', 'Menyasszonyi smink', 90, 18500),
  c10('alkalmi-smink', 'Alkalmi smink', 60, 9000),
  c10('alap-smink', 'Alap smink', 45, 6500),
  c10('fulbeloves', 'Fülbelövés', 20, 8500),
  c10('nanomatrix-hyaluron-plasztika', 'Nanomátrix Hyaluron Plasztika', 60, 36500),

  // 11. Esztétikai kezelések – változatlan árak (Dr. Dézsi Csilla, pontmentes)
  aesthetic('botox-1-no', 'Botox – 1 régió, nőknél', 30, 45000),
  aesthetic('botox-2-no', 'Botox – 2 régió, nőknél', 30, 70000),
  aesthetic('botox-3-no', 'Botox – 3 régió, nőknél', 45, 95000),
  aesthetic('botox-1-ferfi', 'Botox – 1 régió, férfiaknál', 30, 50000),
  aesthetic('botox-2-ferfi', 'Botox – 2 régió, férfiaknál', 30, 75000),
  aesthetic('botox-3-ferfi', 'Botox – 3 régió, férfiaknál', 45, 95000),
  aesthetic('migren-botox', 'Migrén botox', 30, 100000),
  aesthetic('honalj-botox', 'Hónalj botox', 45, 110000),
  aesthetic('nyak-botox', 'Nyak teljes területe – botox', 45, 100000),
  aesthetic('esztetika-hialuron', 'Hyaluron ajaktöltés – 1 ml', 45, 90000),
  aesthetic('hyaluron-orcatoltes-1ml', 'Hyaluron orcatöltés – 1 ml', 45, 90000),
  aesthetic('prp-1-regio', 'PRP – 1 régió', 45, 40000),
  aesthetic('prp-teljes-arc', 'PRP – teljes arc', 60, 90000),
  aesthetic('morpheus-szemkornyek', 'Morpheus – szemkörnyék', 45, 40000),
  aesthetic('morpheus-nyak-dekoltazs', 'Morpheus – nyak és dekoltázs', 60, 100000),
  aesthetic('morpheus-bulldog-toka', 'Morpheus – bulldog és toka', 45, 50000),
  aesthetic('reversha-skin-booster', 'ReversHA® Skin Booster', 45, 70000),
  aesthetic('esztetika-korrekcio', 'Esztétikai korrekció (előzetes kezelés után)', 30, 0),

  // 12. EMSella és EMSculpt testkezelések (kabin-kizárás masszázzsal)
  c12('emsella-kezeles', 'EMSella – medencefenék-erősítő kezelés', 30, 10000),
  c12('emsella-6-berlet', 'EMSella – 6 alkalmas bérlet', 30, 51000),
  c12('emsella-8-berlet', 'EMSella – 8 alkalmas bérlet', 30, 63500),
  c12('ems-alakformalas', 'EMSculpt – elektromágneses izomstimuláció', 30, 12500),
  c12('emscult-6-berlet', 'EMSculpt – 6 alkalmas bérlet', 30, 67500),
  c12('emscult-8-berlet', 'EMSculpt – 8 alkalmas bérlet', 30, 87500),

  // 13. Masszázs – Papdi Vivien Masszőr (kabin-kizárás EMS kezeléssel)
  c13('arcmasszazs', 'Relaxáló svéd masszázs – Teljes hát + választható testrész', 40, 6000, {
    description: 'Papdi Vivien masszőr kezelése (EMS kezeléssel közös kabin miatt nem ütközhet).',
  }),
  c13('sved-masszazs-teljes-test', 'Relaxáló svéd masszázs – Teljes test', 60, 7500),
  c13('talpcsakra-masszazs-30', 'Talpcsakra masszázs, csakra kövekkel (30 perc)', 30, 5000),
  c13('talpcsakra-masszazs-40', 'Talpcsakra masszázs, csakra kövekkel (40 perc)', 40, 6000),
  c13('hatradirozas', 'Hátradírozás', 15, 2500),
  c13('meleg-viaszos-gyertyamasszazs-40', 'Meleg viaszos gyertyamasszázs (40 perc)', 40, 9000),
  c13('meleg-viaszos-gyertyamasszazs-60', 'Meleg viaszos gyertyamasszázs (60 perc)', 60, 9500),
  c13('hawaii-lomi-lomi', 'Hawaii Lomi-Lomi masszázs', 60, 8500),
];
