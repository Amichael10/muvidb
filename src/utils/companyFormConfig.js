/**
 * Derives classification-aware labels, placeholders, icons, and conditional section flags
 * for company creation and editing forms across AdminCompanies, Companies, ClaimCompany,
 * and CompanyDashboard.
 */
export function getCompanyFormConfig(companyType = '') {
  const normalized = String(companyType || '').trim().toLowerCase();

  const isHybrid =
    (normalized.includes('studio') && normalized.includes('academy')) ||
    normalized.includes('production studio & academy');

  const isInstitutionOnly =
    !isHybrid &&
    (normalized === 'academy' ||
      normalized.includes('academy') ||
      normalized.includes('institute') ||
      normalized.includes('institution') ||
      normalized.includes('school'));

  const isInstitution = isInstitutionOnly || isHybrid;
  const isAgency = normalized.includes('agency') || normalized.includes('management');
  const isGuild =
    normalized === 'guild' ||
    normalized.includes('guild') ||
    normalized.includes('association') ||
    normalized.includes('union');
  const isTheatre = normalized.includes('theatre') || normalized.includes('theater') || normalized.includes('stage');
  const isDistribution =
    normalized.includes('distribut') ||
    normalized.includes('stream') ||
    normalized.includes('broadcast');
  const isPostProd = normalized.includes('post') || normalized.includes('vfx');

  if (isHybrid) {
    return {
      category: 'hybrid',
      badgeLabel: 'Production Studio & Academy',
      badgeIcon: 'solar:buildings-3-bold',
      summary: 'Showing both studio production details and institution curriculum / admissions fields.',
      showInstitutionFields: true,
      showProductionFields: false, // InstitutionFieldsEditor already collects founder_name & affiliated_studio
      emailLabel: 'Business & Admissions Email',
      emailPlaceholder: 'info@... or admissions@...',
      phoneLabel: 'Studio & Admissions Phone',
      phonePlaceholder: '+234 800 ...',
      urlLabel: 'Booking / Admissions Portal URL',
      urlPlaceholder: 'https://.../apply or bookings link',
      focusLabel: 'Slate & Training Programmes',
      focusPlaceholder: 'e.g. Feature Films, Stage Plays, Acting Intensives',
      bannerLabel: 'Studio / Campus Banner URL',
      bannerPlaceholder: 'https://... (studio or campus banner)',
      overviewLabel: 'Company & Academy Overview',
      overviewPlaceholder: 'Describe your production slate, creative academy programmes, and flagship work...',
      websitePlaceholder: 'https://yourstudio.com',
      foundedPlaceholder: 'e.g. 2018',
      hqPlaceholder: 'e.g. Lagos, Nigeria',
    };
  }

  if (isInstitution) {
    return {
      category: 'institution',
      badgeLabel: 'Institution / Academy Profile',
      badgeIcon: 'solar:diploma-verified-bold',
      summary: 'Showing admissions portal, campus details, faculties, prospectus PDF, alumni, and accreditations.',
      showInstitutionFields: true,
      showProductionFields: false,
      emailLabel: 'Admissions / Registrar Email',
      emailPlaceholder: 'admissions@academy.edu.ng',
      phoneLabel: 'Admissions Desk Phone',
      phonePlaceholder: '+234 800 ...',
      urlLabel: 'Admissions / Cohort Portal URL',
      urlPlaceholder: 'https://.../apply (application or cohort form)',
      focusLabel: 'Programs & Curriculum Tracks',
      focusPlaceholder: 'e.g. Directing, Acting, Cinematography, Screenwriting',
      bannerLabel: 'Campus / Banner Image URL',
      bannerPlaceholder: 'https://... (campus or showcase banner)',
      overviewLabel: 'Institution Overview',
      overviewPlaceholder: 'Describe courses, pedagogy, alumni outcomes, and flagship cohorts...',
      websitePlaceholder: 'https://academy.edu.ng',
      foundedPlaceholder: 'e.g. 2010',
      hqPlaceholder: 'e.g. Victoria Island, Lagos',
    };
  }

  if (isAgency) {
    return {
      category: 'agency',
      badgeLabel: 'Talent Agency & Management',
      badgeIcon: 'solar:users-group-rounded-bold',
      summary: 'Showing talent representation contact details, roster portal, and principal management info.',
      showInstitutionFields: false,
      showProductionFields: true,
      productionSectionTitle: 'Agency & Representation Details',
      founderLabel: 'Founder / Principal Agent',
      founderPlaceholder: 'e.g. Lead Talent Agent or Managing Partner',
      affiliateLabel: 'Partner Casting / Sister Studio',
      affiliatePlaceholder: 'e.g. Partner agency or casting collective',
      emailLabel: 'Casting / Representation Email',
      emailPlaceholder: 'casting@agency.com',
      phoneLabel: 'Booking / Agency Desk Phone',
      phonePlaceholder: '+234...',
      urlLabel: 'Talent Roster / Submission URL',
      urlPlaceholder: 'https://.../roster or talent submission link',
      focusLabel: 'Representation Specialties',
      focusPlaceholder: 'e.g. Actors, Directors, Screenwriters, Voice Artists',
      bannerLabel: 'Agency Header / Banner URL',
      bannerPlaceholder: 'https://... (agency banner)',
      overviewLabel: 'Agency Overview',
      overviewPlaceholder: 'Describe roster focus, notable talent placements, and casting territories...',
      websitePlaceholder: 'https://agency.com',
      foundedPlaceholder: 'e.g. 2019',
      hqPlaceholder: 'e.g. Lekki, Lagos, Nigeria',
    };
  }

  if (isTheatre) {
    return {
      category: 'theatre',
      badgeLabel: 'Stage & Theatre House',
      badgeIcon: 'solar:masks-bold',
      summary: 'Showing stage theatre repertoire, box office ticketing link, artistic leadership, and press contact.',
      showInstitutionFields: false,
      showProductionFields: true,
      productionSectionTitle: 'Theatre & Leadership Details',
      founderLabel: 'Artistic Director / Founder',
      founderPlaceholder: 'e.g. Aramide Ngaju / Oluwatomilola Adeniran',
      affiliateLabel: 'Resident Venue / Partner Troupe',
      affiliatePlaceholder: 'e.g. MUSON Centre or Partner Collective',
      emailLabel: 'Box Office / Press Email',
      emailPlaceholder: 'hello@theatrecompany.com',
      phoneLabel: 'Box Office / Enquiries Phone',
      phonePlaceholder: '+234...',
      urlLabel: 'Tickets / Box Office URL',
      urlPlaceholder: 'https://eventporte.com/... or box office link',
      focusLabel: 'Repertoire & Stage Focus',
      focusPlaceholder: 'e.g. Stage Plays, Musicals, Touring Theatre, Cabarets',
      bannerLabel: 'Stage Showcase Banner URL',
      bannerPlaceholder: 'https://... (stage photography or marquee banner)',
      overviewLabel: 'Theatre House Overview',
      overviewPlaceholder: 'Describe stage productions, touring repertoire, festivals, and artistic mission...',
      websitePlaceholder: 'https://theatrecompany.com',
      foundedPlaceholder: 'e.g. 2022',
      hqPlaceholder: 'e.g. Lagos, Nigeria',
    };
  }

  if (isGuild) {
    return {
      category: 'guild',
      badgeLabel: 'Industry Guild & Association',
      badgeIcon: 'solar:shield-user-bold',
      summary: 'Showing guild leadership, membership application link, advocacy focus, and executive directory.',
      showInstitutionFields: false,
      showProductionFields: true,
      productionSectionTitle: 'Guild & Association Details',
      founderLabel: 'President / Executive Lead',
      founderPlaceholder: 'e.g. Tosin Adeyemi',
      affiliateLabel: 'Affiliated Body / Coalition',
      affiliatePlaceholder: 'e.g. Theatre & Creative Arts Coalition',
      emailLabel: 'Secretariat / Enquiries Email',
      emailPlaceholder: 'contact@guild.org',
      phoneLabel: 'Secretariat Phone',
      phonePlaceholder: '+234...',
      urlLabel: 'Membership Application / Join URL',
      urlPlaceholder: 'https://... (membership form or portal)',
      focusLabel: 'Mandate & Practice Focus',
      focusPlaceholder: 'e.g. Musical Theatre, Stage Plays, Artist Advocacy & Training',
      bannerLabel: 'Guild Showcase Banner URL',
      bannerPlaceholder: 'https://... (guild crest, festival, or ensemble banner)',
      overviewLabel: 'Guild Vision, Mission & Overview',
      overviewPlaceholder: 'Describe guild vision, mission, membership benefits, and advocacy...',
      websitePlaceholder: 'https://amtang.org/',
      foundedPlaceholder: 'e.g. 2024',
      hqPlaceholder: 'e.g. Lagos, Nigeria',
    };
  }

  if (isDistribution) {
    return {
      category: 'distribution',
      badgeLabel: 'Distribution / Platform',
      badgeIcon: 'solar:clapperboard-open-play-bold',
      summary: 'Showing acquisitions contact, territory distribution rights, watch portal, and executive info.',
      showInstitutionFields: false,
      showProductionFields: true,
      productionSectionTitle: 'Distribution & Executive Details',
      founderLabel: 'CEO / Head of Acquisitions',
      founderPlaceholder: 'e.g. Managing Director',
      affiliateLabel: 'Parent Network / Exhibitor Group',
      affiliatePlaceholder: 'e.g. Parent media group or cinema chain',
      emailLabel: 'Acquisitions / Licensing Email',
      emailPlaceholder: 'acquisitions@distributor.com',
      phoneLabel: 'Licensing Desk Phone',
      phonePlaceholder: '+234...',
      urlLabel: 'Catalogue / Watch Portal URL',
      urlPlaceholder: 'https://... (streaming portal or catalogue page)',
      focusLabel: 'Territory & Catalogue Focus',
      focusPlaceholder: 'e.g. Theatrical Distribution, West Africa, SVOD, Pan-African',
      bannerLabel: 'Platform / Catalogue Banner URL',
      bannerPlaceholder: 'https://... (brand or editorial banner)',
      overviewLabel: 'Distribution Overview',
      overviewPlaceholder: 'Describe theatrical footprint, streaming territories, notable releases, and catalogue...',
      websitePlaceholder: 'https://distributor.com',
      foundedPlaceholder: 'e.g. 2012',
      hqPlaceholder: 'e.g. Lagos, Nigeria',
    };
  }

  // Default: Production Company / Studio / Post-Production
  return {
    category: isPostProd ? 'post_production' : 'production',
    badgeLabel: isPostProd ? 'Post-Production & VFX' : 'Production Company & Studio',
    badgeIcon: 'solar:clapperboard-edit-bold',
    summary: isPostProd
      ? 'Showing post-production services, reel links, executive supervision, and studio contact info.'
      : 'Showing production company info — creative slate, leadership, business inquiries, and showreel / IMDb links.',
    showInstitutionFields: false,
    showProductionFields: true,
    productionSectionTitle: isPostProd ? 'Post-Production House Details' : 'Production Company Details',
    founderLabel: isPostProd ? 'Head of Post / Lead Supervisor' : 'Founder / Executive Producer',
    founderPlaceholder: isPostProd ? 'e.g. Lead Colourist / VFX Supervisor' : 'e.g. Founder or Lead Producer',
    affiliateLabel: 'Parent Studio / Partner House',
    affiliatePlaceholder: 'e.g. Sister production arm or partner distributor',
    emailLabel: 'Business / Press Email',
    emailPlaceholder: 'info@productioncompany.com',
    phoneLabel: 'Production Office Phone',
    phonePlaceholder: '+234...',
    urlLabel: isPostProd ? 'Showreel / Portfolio URL' : 'Showreel / IMDb / Slate URL',
    urlPlaceholder: 'https://www.imdb.com/company/... or showreel link',
    focusLabel: isPostProd ? 'Post-Production Specialties' : 'Production Slate & Genres',
    focusPlaceholder: isPostProd
      ? 'e.g. Color Grading, Sound Design, Editing, VFX'
      : 'e.g. Feature Films, Stage Plays, Series, Documentaries',
    bannerLabel: 'Studio / Editorial Banner URL',
    bannerPlaceholder: 'https://... (studio showcase or key art banner)',
    overviewLabel: 'Company Overview',
    overviewPlaceholder: "Overview of the company's productions, distribution footprint, awards, and creative slate...",
    websitePlaceholder: 'https://yourstudio.com',
    foundedPlaceholder: 'e.g. 2016',
    hqPlaceholder: 'e.g. Lagos, Nigeria',
  };
}
