// Catégories par défaut et règles de reconnaissance intégrées.
// Rien de personnel ici : uniquement des enseignes et mots-clés publics (Suisse + France voisine).
// Ce que l'app apprend de TES corrections reste dans la base locale du téléphone.

/** kind : income | expense | saving | transfer — nature (dépenses) : fixe | essentiel | envies */
export const DEFAULT_CATEGORIES = [
  { id: 'salaire', name: 'Salaire', emoji: '💼', kind: 'income' },
  { id: 'indemnites', name: 'Chômage & indemnités', emoji: '🛟', kind: 'income' },
  { id: 'autres-revenus', name: 'Autres revenus', emoji: '➕', kind: 'income' },

  { id: 'loyer', name: 'Loyer & logement', emoji: '🏠', kind: 'expense', nature: 'fixe' },
  { id: 'assurance-maladie', name: 'Assurance maladie', emoji: '🩺', kind: 'expense', nature: 'fixe' },
  { id: 'assurances', name: 'Autres assurances', emoji: '🛡️', kind: 'expense', nature: 'fixe' },
  { id: 'impots', name: 'Impôts', emoji: '🏛️', kind: 'expense', nature: 'fixe' },
  { id: 'telecom', name: 'Téléphone & internet', emoji: '📶', kind: 'expense', nature: 'fixe' },
  { id: 'energie', name: 'Énergie & redevances', emoji: '⚡', kind: 'expense', nature: 'fixe' },
  { id: 'abonnements', name: 'Abonnements', emoji: '🔁', kind: 'expense', nature: 'fixe' },
  { id: 'frais-bancaires', name: 'Frais bancaires', emoji: '🏦', kind: 'expense', nature: 'fixe' },

  { id: 'courses', name: 'Courses', emoji: '🛒', kind: 'expense', nature: 'essentiel' },
  { id: 'sante', name: 'Santé', emoji: '💊', kind: 'expense', nature: 'essentiel' },
  { id: 'carburant', name: 'Carburant', emoji: '⛽', kind: 'expense', nature: 'essentiel' },
  { id: 'voiture', name: 'Voiture & parking', emoji: '🚗', kind: 'expense', nature: 'essentiel' },
  { id: 'transports', name: 'Transports', emoji: '🚆', kind: 'expense', nature: 'essentiel' },

  { id: 'restaurants', name: 'Restaurants & sorties', emoji: '🍔', kind: 'expense', nature: 'envies' },
  { id: 'shopping', name: 'Shopping', emoji: '🛍️', kind: 'expense', nature: 'envies' },
  { id: 'maison', name: 'Maison & déco', emoji: '🛋️', kind: 'expense', nature: 'envies' },
  { id: 'loisirs', name: 'Loisirs & sport', emoji: '🎳', kind: 'expense', nature: 'envies' },
  { id: 'voyages', name: 'Voyages & hôtels', emoji: '✈️', kind: 'expense', nature: 'envies' },
  { id: 'beaute', name: 'Coiffeur & beauté', emoji: '💈', kind: 'expense', nature: 'envies' },
  { id: 'cadeaux', name: 'Cadeaux & dons', emoji: '🎁', kind: 'expense', nature: 'envies' },
  { id: 'twint-amis', name: 'TWINT entre amis', emoji: '🤝', kind: 'expense', nature: 'envies' },
  { id: 'cartes', name: 'Cartes & recharges', emoji: '💳', kind: 'expense', nature: 'envies' },
  { id: 'especes', name: 'Retraits d’espèces', emoji: '💵', kind: 'expense', nature: 'envies' },
  { id: 'amendes', name: 'Amendes & frais admin.', emoji: '🚨', kind: 'expense', nature: 'envies' },
  { id: 'divers', name: 'Divers', emoji: '📦', kind: 'expense', nature: 'envies' },

  { id: 'epargne', name: 'Épargne & placements', emoji: '📈', kind: 'saving' },
  { id: 'transfert', name: 'Transferts internes', emoji: '↔️', kind: 'transfer' },

  { id: 'a-classer', name: 'À classer', emoji: '❓', kind: 'expense', nature: 'inconnu' },
];

export const UNSORTED = 'a-classer';

export const NATURES = {
  fixe: { label: 'Charges fixes', short: 'Fixe', hint: 'Loyer, assurances, impôts, abonnements' },
  essentiel: { label: 'Essentiel', short: 'Essentiel', hint: 'Courses, santé, déplacements' },
  envies: { label: 'Envies', short: 'Envies', hint: 'Tout ce dont tu pourrais te passer' },
  inconnu: { label: 'À classer', short: 'À classer', hint: 'Pas encore catégorisé' },
};

/**
 * Règles intégrées, testées dans l'ordre sur la clé marchand (MAJUSCULES, sans accents ni chiffres).
 * [catégorie, expression, enseigne?, étiquette?]
 *   enseigne  : regroupe toutes les succursales sous un même marchand (« Coop », « McDonald's »…)
 *   étiquette : sert aux analyses (depannage, fastfood, mobile, internet, musique, video, cloud, fitness…)
 */
const R = (cat, re, brand = null, tag = null, alt = null) => ({ cat, re, brand, tag, alt });

// Une station-service vend du carburant ET des en-cas ; le libellé bancaire ne dit pas lequel.
// On tranche sur le montant : à la pompe on paie gros ou « rond » (25.04, 30.19) ; au shop, des petites sommes.
const pumpLike = (a) => a >= 40 || (a >= 15 && (a % 5 < 0.4 || a % 5 > 4.7));
const FUEL_AT_SHOP = { cat: 'carburant', tag: null, test: pumpLike };
const SNACK_AT_PUMP = { cat: 'courses', tag: 'depannage', test: (a) => a < 10 };

export const BUILTIN_RULES = [
  // ── Télécom (avant les enseignes homonymes : Coop Mobile, Galaxus Mobile) ──
  R('telecom', /\bCOOP ?MOBILE\b/, 'Coop Mobile', 'mobile'),
  R('telecom', /\bGALAXUS MOBILE\b/, 'Galaxus Mobile', 'mobile'),
  R('telecom', /\bDIGITEC CONNECT\b/, 'Digitec Connect', 'mobile'),
  R('telecom', /\bSWISSCOM\b/, 'Swisscom', 'telecom'),
  R('telecom', /\bWINGO\b/, 'Wingo', 'telecom'),
  R('telecom', /\bSUNRISE\b/, 'Sunrise', 'telecom'),
  R('telecom', /\bSALT (MOBILE|SA|HOME|FIBER)\b|^SALT$/, 'Salt', 'telecom'),
  R('telecom', /\bLYCA ?MOBILE\b/, 'Lycamobile', 'mobile'),
  R('telecom', /\bYALLO\b/, 'Yallo', 'mobile'),
  R('telecom', /\bLEBARA\b/, 'Lebara', 'mobile'),
  R('telecom', /\bM BUDGET MOBILE\b|\bTALKTALK\b|\bQUICKLINE\b|\bINIT\b|\bNET PLUS\b|\bUPC\b|\bTEL ?SELL\b/, null, 'telecom'),

  // ── Abonnements numériques ──
  R('abonnements', /\bGALAXUS ABOS?\b/, 'Galaxus Abos'),
  R('abonnements', /\bSPOTIFY/, 'Spotify', 'musique'),
  R('abonnements', /\bDEEZER\b|\bAPPLE MUSIC\b|\bTIDAL\b|\bQOBUZ\b/, null, 'musique'),
  R('abonnements', /\bNETFLIX\b/, 'Netflix', 'video'),
  R('abonnements', /\bDISNEY\b/, 'Disney+', 'video'),
  R('abonnements', /\bPRIME VIDEO\b|\bAMAZON PRIME\b|\bDAZN\b|\bCANAL ?PLUS\b|\bSKY (SWITZERLAND|SHOW|SPORT)\b|\bBLUE TV\b|\bPARAMOUNT\b|\bCRUNCHYROLL\b/, null, 'video'),
  R('abonnements', /\bYOUTUBE\b/, 'YouTube', 'video'),
  R('abonnements', /\bAPPLE (COM|DISTRIBUTION|SERVICES)\b|\bITUNES\b|\bICLOUD\b/, 'Apple', 'cloud'),
  R('abonnements', /\bGOOGLE\b/, 'Google', 'cloud'),
  R('abonnements', /\bDROPBOX\b|\bMICROSOFT\b|\bADOBE\b|\bNOTION\b|\bCANVA\b|\bGITHUB\b|\bINFOMANIAK\b|\bOVH\b|\bPROTON\b|\bNORDVPN\b/),
  R('abonnements', /\bOPENAI\b|\bCHATGPT\b|\bANTHROPIC\b|\bCLAUDE AI\b|\bELEVENLABS\b|\bMIDJOURNEY\b|\bPERPLEXITY\b/, null, 'ia'),
  R('abonnements', /\bPLAYSTATION\b|\bNINTENDO\b|\bXBOX\b|\bSTEAM(GAMES)?\b/, null, 'jeux'),
  R('abonnements', /\bAUDIBLE\b|\bPATREON\b|\bLINKEDIN\b|\bDUOLINGO\b|\bSTRAVA\b|\bTINDER\b|\bBUMBLE\b/),

  // ── Carburant (avant Coop / Migros) ──
  R('carburant', /\bMIGROL\b/, 'Migrol', null, SNACK_AT_PUMP),
  R('carburant', /\bSHELL\b/, 'Shell', null, SNACK_AT_PUMP),
  R('carburant', /\bSOCAR\b/, 'Socar', null, SNACK_AT_PUMP),
  R('carburant', /\bTAMOIL\b/, 'Tamoil', null, SNACK_AT_PUMP),
  R('carburant', /\bAVIA\b/, 'Avia', null, SNACK_AT_PUMP),
  R('carburant', /\bBP\b/, 'BP', null, SNACK_AT_PUMP),
  R('carburant', /\bESSO/, 'Esso', null, SNACK_AT_PUMP),
  R('carburant', /\bTOTAL(ENERGIES)?\b/, 'TotalEnergies', null, SNACK_AT_PUMP),
  R('carburant', /\bAGROLA\b|\bENI\b|\bRUEDI RUESSEL\b|\bTANKSTELLE\b|\bSTATION SERVICE\b|\bCARBURANT\b|\bDAC\b/),

  // ── Commerces de dépannage (plus chers qu'un supermarché) ──
  R('courses', /\bCOOP PRONTO\b/, 'Coop Pronto', 'depannage', FUEL_AT_SHOP),
  R('courses', /\bMIGROLINO\b/, 'Migrolino', 'depannage', FUEL_AT_SHOP),
  R('courses', /^AVEC\b/, 'avec', 'depannage'),
  R('courses', /\bK KIOSK\b|\bKIOSK\b|\bVALORA\b|\bRELAY\b|\bPRESS BOOKS\b/, 'Kiosque', 'depannage'),

  // ── Voiture & parking ──
  R('voiture', /\bPARKING ?PAY\b|\bPARKINGS?\b|\bPARKHAUS\b|\bEASYPARK\b|\bPAYBYPHONE\b/, null, 'parking'),
  R('voiture', /\bATMB\b|\bA R E A\b|\bAPRR\b|\bSANEF\b|\bVINCI AUTOROUTES?\b|\bAUTOROUTES?\b|\bPEAGE\b|\bVIGNETTE\b/, null, 'peage'),
  R('voiture', /\bTOURING CLUB\b|\bTCS\b/, 'TCS', 'cotisation'),
  R('voiture', /\bMOBILITY\b/, 'Mobility'),
  R('voiture', /\bPNEUS?\b|\bGARAGE\b|\bCARROSSERIE\b|\bOFFICE CANTONAL DES VEHICULES\b|\bSERVICE DES AUTOMOBILES\b|\bEUROPCAR\b|\bHERTZ\b|\bSIXT\b|\bLAVAGE\b|\bCAR ?WASH\b/),

  // ── Transports ──
  R('transports', /\bSBB\b|\bCFF\b|\bTPG\b|\bBLS\b|\bUNIRESO\b|\bFAIRTIQ\b|\bEASYRIDE\b|\bFLIXBUS\b|\bSNCF\b|\bTAXI\b|\bTAXIPHONE\b|\bBOLT\b|\bLEMAN EXPRESS\b/),
  R('restaurants', /\bUBER ?EATS\b|\bJUST ?EAT\b|\bSMOOD\b|\bEAT CH\b|\bDELIVEROO\b/, null, 'livraison'),
  R('transports', /\bUBER\b/, 'Uber'),

  // ── Loisirs (avant « BOWL », « BAR », « CLUB ») ──
  R('loisirs', /\bFITNESS\b|\bGYM\b|\bCROSSFIT\b|\bLET S GO\b|\bHARMONY\b/, null, 'fitness'),
  R('loisirs', /\bPATHE\b/, 'Pathé'),
  R('loisirs', /BOWLING|\bPINBOWL\b|CINEMA\b|\bKINO\b|\bWALIBI\b|\bEUROPA ?PARK\b|\bAQUAPARC\b|\bLASER ?GAME\b|\bESCAPE\b|\bKARTING\b/),
  R('loisirs', /\bTICKETCORNER\b|\bTICKETMASTER\b|\bEVENTIM\b|\bFNAC SPECTACLES\b|\bSTARTICKET\b|\bMUSEE\b|\bTHEATRE\b/),
  R('loisirs', /\bDECATHLON\b/, 'Decathlon'),
  R('loisirs', /\bOCHSNER SPORT\b|\bINTERSPORT\b|\bSPORT ?XX\b|\bCLUB\b/),

  // ── Maison & déco ──
  R('maison', /\bIKEA\b/, 'IKEA'),
  R('maison', /\bJYSK\b/, 'JYSK'),
  R('maison', /\bMOE?MAX\b/, 'Mömax'),
  R('maison', /\bJUMBO\b/, 'Jumbo'),
  R('maison', /\bHORNBACH\b|\bBAUHAUS\b|\bOBI\b|\bCONFORAMA\b|\bPFISTER\b|\bMICASA\b|\bBENUTA\b|\bLEROY MERLIN\b|\bCASTORAMA\b|\bLANDI\b|\bDO IT\b|\bBUT\b|\bMAISONS DU MONDE\b|\bFLY\b/),

  // ── Shopping ──
  R('shopping', /\bDIGITEC\b|\bGALAXUS\b/, 'Digitec Galaxus'),
  R('shopping', /\bZALANDO\b/, 'Zalando'),
  R('shopping', /\bAMAZON\b|\bAMZN\b/, 'Amazon'),
  R('shopping', /\bTEMU\b|\bALIEXPRESS\b|\bSHEIN\b|\bWISH\b|\bEBAY\b|\bRICARDO\b|\bANIBIS\b|\bVINTED\b/),
  R('shopping', /\bPRIMARK\b/, 'Primark'),
  R('shopping', /\bITX RETAIL\b|\bZARA\b|\bBERSHKA\b|\bPULL ?BEAR\b|\bUNIQLO\b|\bNIKE\b|\bADIDAS\b|\bFOOT ?LOCKER\b|\bSNIPES\b|\bJD SPORTS\b|\bCHICOREE\b|\bNEW YORKER\b|\bMANGO\b|\bCALZEDONIA\b/),
  R('shopping', /\bOCHSNER\b|\bDOSENBACH\b|\bMANOR\b|\bGLOBUS\b|\bFNAC\b|\bMEDIA ?MARKT\b|\bINTERDISCOUNT\b|\bMELECTRONICS\b|\bAPPLE STORE\b|\bPAYOT\b|\bACTION\b/),

  // ── Santé ──
  R('sante', /\bAMAVITA\b/, 'Amavita', 'pharmacie'),
  R('sante', /PHARMACIE|\bAPOTHEKE\b|\bSUN ?STORE\b|\bBENU\b|\bREDCARE\b|\bDROGUERIE\b/, null, 'pharmacie'),
  R('sante', /\bMEDECINS?\b|\bDENTISTES?\b|\bDENTAIRE\b|\bZAHNARZT\b|\bHUG\b|\bHOPITAL\b|\bHOPITAUX\b|\bCLINIQUE\b|\bLABORATOIRE\b|\bUNILABS\b|\bPHYSIO|\bOPTIQUE\b|\bOPTIC\b|\bVISILAB\b|\bFIELMANN\b|\bCABINET MEDICAL\b|\bMEDBASE\b/),

  // ── Assurances ──
  R('assurance-maladie', /\bASSURA\b/, 'Assura'),
  R('assurance-maladie', /\bCSS\b|\bHELSANA\b|\bSWICA\b|\bSANITAS\b|\bVISANA\b|\bCONCORDIA\b|\bGROUPE MUTUEL\b|\bSYMPANY\b|\bKPT\b|\bATUPRI\b|\bOKK\b|\bEGK\b|\bAQUILANA\b/),
  R('assurances', /\bGENERALI\b/, 'Generali'),
  R('assurances', /\bBALOISE\b/, 'Baloise'),
  R('assurances', /\bAXA\b/, 'AXA'),
  R('assurances', /\bMOBILIERE\b|\bMOBILIAR\b|\bVAUDOISE\b|\bHELVETIA\b|\bALLIANZ\b|\bSMILE DIRECT\b|\bZURICH (ASSURANCE|VERSICHERUNG|COMPAGNIE)\b|\bFIRSTCAUTION\b|\bSWISSCAUTION\b|\bPROTECTION JURIDIQUE\b|\bASSURANCES?\b|\bVERSICHERUNG(EN)?\b/),

  // ── Impôts, amendes, administration ──
  R('impots', /\bCONTRIBUTIONS PUBLIQUES\b|\bADMINISTRATION FISCALE\b|\bIMPOTS?\b|\bSTEUERAMT\b|\bSTEUERVERWALTUNG\b|\bSERVICE DES CONTRIBUTIONS\b/),
  R('amendes', /\bPOLICE\b|\bAMENDES?\b|\bCONTRAVENTIONS?\b|\bPOURSUITES\b|\bORDNUNGSBUSSEN?\b/),

  // ── Logement & énergie ──
  R('loyer', /\bIMMOBILIER(E|S)?\b|\bREGIE\b|\bGERANCE\b|\bFONCIERE\b|\bIMMOBILIEN\b|\bLIEGENSCHAFTEN?\b|\bCOOPERATIVE D HABITATION\b/),
  R('loyer', /\bNAEF\b|\bPILET RENAUD\b|\bWINCASA\b|\bLIVIT\b|\bROSSET\b|\bBROLLIET\b|\bMOSER VERNET\b|\bBERNARD NICOD\b|\bPRIVERA\b|\bCOGESTIM\b|\bGEROFINANCE\b|\bDOMICIM\b|\bDE RHAM\b/),
  R('energie', /\bSTADT ZUE?RICH ELEKTRIZITAE?TSWERK\b|\bEWZ\b/, 'ewz'),
  R('energie', /\bELEKTRIZITAE?TSWERK\b|\bSERVICES INDUSTRIELS\b|\bROMANDE ENERGIE\b|\bGROUPE E\b|\bBKW\b|\bENERGIE\b|\bSERAFE\b|\bBILLAG\b/),

  // ── Coiffeur & beauté (avant « BAR ») ──
  R('beaute', /\bDOUGLAS/, 'Douglas'),
  R('beaute', /\bBARB|\bCOIFF|\bHAIR\b|\bBEAUTE\b|\bNAILS?\b|\bSEPHORA\b|\bMARIONNAUD\b|\bINSTITUT\b/),

  // ── Voyages ──
  R('voyages', /\bIBIS\b/, 'Ibis'),
  R('voyages', /\bEASYJET\b|\bSWISS INTERNATIONAL AIR\b|\bAIR FRANCE\b|\bRYANAIR\b|\bAIRBNB\b|\bBOOKING\b|\bEXPEDIA\b|\bHOTELS?\b|\bHOSTEL\b|\bNOVOTEL\b|\bDNATA\b/),

  // ── Restaurants & sorties ──
  R('restaurants', /\bMC ?DONALD ?S?\b/, 'McDonald’s', 'fastfood'),
  R('restaurants', /\bBURGER KING\b/, 'Burger King', 'fastfood'),
  R('restaurants', /\bKFC\b|\bSUBWAY\b|\bFIVE GUYS\b|\bDOMINO S?\b|\bHOLY COW\b|\bTACOS?\b|KEBAB|\bBURGERS?\b|\bGYROS\b|\bSMASH(ER)?\b|\bFAST FOOD\b|\bTASTY\b|\bPOULET\b|\bDONER\b/, null, 'fastfood'),
  R('restaurants', /\bSTARBUCKS\b|\bCAFE\b|\bCOFFEE\b|\bTEA ?ROOM\b/, null, 'cafe'),
  R('restaurants', /\bRESTAURANT\b|\bTRATTORIA\b|\bPIZZ|\bCREPERIE\b|\bBRASSERIE\b|\bBISTRO|\bGRILL\b|\bSUSHI\b|\bRAMEN\b|\bTHAI\b|\bDINER\b|\bBBQ\b|\bAUTOGRILL\b|\bFOOD\b|\bBAR\b|\bPUB\b|\bSALUMERIA\b|\bTRAITEUR\b|\bCANTINE\b/),

  // ── Courses ──
  R('courses', /\bCOOP\b/, 'Coop'),
  R('courses', /\bMIGROS\b/, 'Migros'),
  R('courses', /\bDENNER\b/, 'Denner'),
  R('courses', /\bLIDL\b/, 'Lidl'),
  R('courses', /\bALDI\b/, 'Aldi'),
  R('courses', /\bINTERMARCHE\b/, 'Intermarché'),
  R('courses', /\bLECLERC\b/, 'E.Leclerc'),
  R('courses', /\bCARREFOUR\b/, 'Carrefour'),
  R('courses', /\bVOLG\b|\bSPAR\b|\bAUCHAN\b|\bMONOPRIX\b|\bSUPER U\b|\bGRAND FRAIS\b|\bPICARD\b|\bNETTO\b|\bCASINO SUPERMARCHE\b|\bBIOCOOP\b/),
  R('courses', /SUPERMARKET|SUPERMARCHE|\bEPICERIE\b|\bMARKET\b|\bMARCHE\b|BOULANGERIE|\bPANETIER\b|\bBOUCHERIE\b|\bPRIMEUR\b|\bFROMAGERIE\b/),

  // ── Aéroports (après les enseignes : « Migros Aéroport » reste des courses) ──
  R('voyages', /\bAEROPORT\b|\bFLUGHAFEN\b|\bAIRPORT\b|\bTRAVEL\b/),

  // ── Cadeaux, poste, divers ──
  R('cadeaux', /\bFLEUR|\bBLUMEN\b|\bCROIX ROUGE\b|\bUNICEF\b|\bMEDECINS SANS FRONTIERES\b|\bWWF\b|\bCARITAS\b/),
  R('divers', /\bPOSTE? CH\b|\bPOST ONLINE\b|\bLA POSTE\b|\bTABAC\b/),

  // ── Épargne, placements et cartes ──
  R('epargne', /\bINTERACTIVE BROKERS\b|\bSWISSQUOTE\b|\bDEGIRO\b|\bSAXO\b|\bVIAC\b|\bFRANKLY\b|\bFINPENSION\b|\bTRUE ?WEALTH\b|\bSELMA\b|\bPILIER\b|\bPREVOYANCE\b|\bEPARGNE\b|\bSPARKONTO\b|\bCORNERTRADER\b/),
  R('cartes', /\bREVOLUT\b/, 'Revolut'),
  R('cartes', /\bPAYPAL\b/, 'PayPal'),
  R('cartes', /\bWISE\b|\bNEON\b|\bN ?26\b|\bYUH\b|\bZAK\b|\bSKRILL\b/),

  // ── Revenus ──
  R('indemnites', /\bCHOMAGE\b|\bARBEITSLOSENKASSE\b|\bCAISSE DE COMPENSATION\b|\bALLOCATIONS?\b|\bSUVA\b|\bAVS\b|\bHOSPICE GENERAL\b/),
];

/** Catégorie déduite du seul type d'écriture bancaire, quand il ne laisse aucun doute. */
export const TYPE_CATEGORY = {
  salary: 'salaire',
  card_topup: 'cartes',
  bank_fee: 'frais-bancaires',
  atm_out: 'especes',
  atm_in: 'autres-revenus',
  twint_p2p: 'twint-amis',
};

export function matchBuiltin(key) {
  for (const rule of BUILTIN_RULES) if (rule.re.test(key)) return rule;
  return null;
}
