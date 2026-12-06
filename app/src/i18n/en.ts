/**
 * English interface text. Wording from the Figma Make prototype is kept word for word (AD-39);
 * lines marked "new" have no prototype equivalent. Every key must also exist in fr.ts.
 */
export const en = {
  'app.name': 'Stitch Connect',

  // Common
  'common.back': 'Back',
  'common.continue': 'Continue',
  'common.saving': 'Saving…',
  'common.done': 'Done',
  'common.optional': 'optional',
  'common.cancel': 'Cancel',
  'common.change': 'Change',
  'common.close': 'Close',
  'kicker.client': 'Client',
  'kicker.tailor': 'Tailor',
  'kicker.step': 'Step {n} of 3',

  // Welcome (prototype: Auth → 'welcome' step)
  'welcome.titleStart': 'Tailors and clients,',
  'welcome.titleEnd': 'together.',
  'welcome.create': 'Create an account',
  'welcome.signIn': 'Sign in',

  // Welcome carousel (prototype: SLIDES)
  'carousel.label': 'Tailors and clients on Stitch Connect',
  'carousel.showPhoto': 'Show photo',
  'slide.tag.tailors': 'For tailors',
  'slide.tag.together': 'Together',
  'slide.tag.clients': 'For clients',
  'slide1.line': 'Show the work your hands are proud of',
  'slide1.alt': 'A tailor with a tape measure around her neck pinning a linen dress on a dress form',
  'slide2.line': 'Measured with care, fitted in person',
  'slide2.alt': 'A tailor with a tape measure around his neck measuring a smiling client at the shoulders',
  'slide3.line': 'Clothes that fit the way you live',
  'slide3.alt': 'A client trying on a tailored tan blazer and brown trousers in front of a mirror',
  'slide4.line': 'Choose the fabric side by side',
  'slide4.alt': 'A tailor and a client laughing together while choosing kente and ankara fabric',
  'slide5.line': 'Find your tailor from anywhere',
  'slide5.alt': 'A client on a sofa browsing tailors on his phone',

  // Interface language (AD-07)
  'lang.label': 'Language',
  'lang.en': 'English',
  'lang.fr': 'Français',

  // Role step
  'role.titleSignup': 'How will you use Stitch Connect?',
  'role.titleSignin': 'Sign in as',
  'role.client': 'I need a tailor',
  'role.clientNote': 'Find a tailor, share your measurements and order clothes',
  'role.tailor': 'I am a tailor',
  'role.tailorNote': 'Show your work, keep client measurements and take orders',

  // About you
  'details.title': 'About you',
  'field.name': 'Your name',
  'field.namePh': 'Full name',
  'field.workshop': 'Workshop name',
  'field.workshopPh': 'The name clients know you by',
  'place.countryClient': 'Country',
  'place.countryTailor': 'Country of your shop',
  'place.chooseCountry': 'Choose a country',
  'place.region': 'Region',
  'place.chooseRegion': 'Choose a region',
  'place.city': 'City or town',
  'place.cityPhClient': 'Douala',
  'place.cityPhTailor': 'Where your shop is',
  'place.area': 'Area',
  'place.areaPh': 'Akwa, Bonapriso, Bastos…',
  'err.country': 'Choose your country.',
  'err.region': 'Choose your region.',
  'err.city': 'Type your city or town.',
  'spec.label': 'What you specialise in',
  'spec.placeholder': 'Choose up to five',
  'spec.max': 'You can pick up to five.',
  'gender.label': 'Measurements for',
  'gender.female': 'Woman',
  'gender.male': 'Man',
  'gender.hint': 'Women and men have different sets of measurements.',
  'chatLang.label': 'Language you chat in',
  'err.name': 'Tell us your name.',
  'err.workshop': 'What is your workshop called?',
  'err.specialties': 'Pick at least one thing you specialise in.',
  'err.gender': 'Choose which measurements apply to you.',

  // Terms (new, AD-34)
  'terms.prefix': 'I have read the',
  'terms.privacy': 'Privacy Policy',
  'terms.and': 'and',
  'terms.terms': 'Terms of Use',
  'terms.required': 'Tick the box to continue, or choose Exit.',
  'terms.exit': 'Exit',
  'terms.draftNote': 'Working draft for testing. The final version will be published before launch.',

  // Phone
  'phone.title': 'Your WhatsApp number',
  'phone.intro': 'Enter your WhatsApp number. You will confirm it by sending us a short WhatsApp message.',
  'phone.introNoCheck': 'Enter your WhatsApp number.',
  'phone.label': 'WhatsApp number',
  'phone.placeholder': 'Phone number',
  'phone.countryCode': 'Country code',
  'err.phoneEnter': 'Enter your WhatsApp number.',
  'err.phoneCountry': 'Choose your country code.',
  'err.phoneLength': '{country} numbers have {n} digits after +{dial}.',
  'forgot.title': 'Reset your PIN',
  'forgot.intro': 'Enter the WhatsApp number linked to your account.',

  // Verify on WhatsApp (new, AD-16)
  'verify.title': 'Verify on WhatsApp',
  'verify.intro': 'Send this code to Stitch Connect on WhatsApp from {phone}.',
  'verify.open': 'Open WhatsApp',
  'verify.waiting': 'Waiting for your message…',
  'verify.help': 'Didn’t work?',
  'verify.manual': 'Send this message on WhatsApp to {number}:',
  'verify.newCode': 'Get a new code',
  'verify.newIn': 'New code in {s}s',
  'verify.expired': 'This code has expired. Get a new code.',
  'verify.codeLabel': 'Your code',

  // PIN
  'pin.title': 'Set your PIN',
  'pin.intro': 'Create a 4-to-6 digit PIN to protect your account.',
  'pin.create': 'Create account',
  'pin.resetTitle': 'Set a new PIN',
  'pin.resetButton': 'Save and sign in',
  'pin.label': 'PIN',
  'pin.confirm': 'Confirm PIN',
  'err.pinLength': 'Your PIN must be 4 to 6 digits.',
  'err.pinMatch': 'PINs do not match.',
  'err.pinEnter': 'Enter your PIN.',
  'toast.pinChanged': 'PIN changed',

  // Sign in
  'signin.title': 'Welcome back',
  'signin.phone': 'Phone number',
  'signin.button': 'Sign in',
  'signin.busy': 'Signing in…',
  'signin.forgot': 'Forgot PIN?',
  'signin.new': 'New here?',
  'signin.create': 'Create an account',
  'signin.roleMissingClient': 'This account is a client account. To also work as a tailor, add a tailor profile in Profile.',
  'signin.roleMissingTailor': 'This account is a tailor account. To also order as a client, add a client profile in Profile.',

  // Errors from the server
  'err.signin': 'Check your phone number and PIN and try again.',
  'err.locked': 'Too many attempts. Try again in {m} minutes.',
  'err.network': 'No connection. Check your internet and try again.',
  'err.generic': 'Something went wrong. Try again.',
  'err.exists': 'This number already has an account. Sign in instead.',
  'err.noAccount': 'We could not find an account for this number.',
  'err.notConfigured': 'Phone checks are not switched on yet. Please try again later.',
  'err.rate': 'Please wait a moment and try again.',
  'err.verifyFirst': 'Confirm your number on WhatsApp first.',
  'err.currentPin': 'Your current PIN is not right.',
  'err.numberTaken': 'That number is already used by another account.',
  'err.sameNumber': 'That is already your number.',
  'err.human': 'Please complete the security check and try again.',
  'err.paused': 'This will be available soon.',
  'forgot.paused': 'Resetting a PIN will be available soon. Until then, ask the Stitch Connect team for help.',
  'profile.notVerified': 'not verified',
  'profile.numberChangePaused': 'Changing your number will be available soon.',

  // Profile
  'profile.title': 'Profile',
  'profile.aboutClient': 'About you',
  'profile.aboutTailor': 'You and your workshop',
  'field.bio': 'About your work',
  'profile.save': 'Save changes',
  'profile.saved': 'Profile saved',
  'profile.completeLocation': 'Add your country, region and city so you can be matched with people nearby.',
  'profile.chat': 'Chat',
  'profile.app': 'App',
  'profile.uiLanguage': 'Interface language',
  'profile.units': 'Units',
  'units.cm': 'Centimetres (cm)',
  'units.in': 'Inches (in)',
  'profile.signInSection': 'Sign-in',
  'profile.phone': 'Phone number',
  'profile.newNumber': 'New WhatsApp number',
  'profile.newNumberHint': 'You will confirm it with a WhatsApp message from that number.',
  'profile.pin': 'PIN',
  'profile.pinHint': 'Used to sign in',
  'profile.currentPin': 'Current PIN',
  'profile.newPin': 'New PIN',
  'profile.confirmPin': 'Confirm new PIN',
  'profile.savePin': 'Save PIN',
  'profile.signOut': 'Sign out',
  'toast.numberChanged': 'Phone number changed',
  'profile.roles': 'How you use Stitch Connect',
  'profile.usingAs': 'Using Stitch Connect as',
  'profile.addTailor': 'Also use Stitch Connect as a tailor',
  'profile.addClient': 'Also use Stitch Connect as a client',
  'profile.addRole': 'Add',
  'toast.roleAdded': 'Added',
  'profile.delete': 'Delete account',
  'delete.title': 'Delete your account?',
  'delete.body': 'Your profile and everything in it are removed. This cannot be undone.',
  'delete.pin': 'Enter your PIN to confirm',
  'delete.confirm': 'Delete my account',
  'toast.deleted': 'Your account has been deleted',


  // M2: app frame (prototype TabBar)
  'tab.tailors': 'Tailors',
  'tab.messages': 'Messages',
  'tab.measurements': 'Measurements',
  'tab.profile': 'Profile',
  'tab.workshop': 'Workshop',
  'tab.requests': 'Requests',
  'tab.clients': 'Clients',
  'soon.body': 'Coming in the next update.', // new (owner answer Q3)
  'welcome.lookAround': 'Look around first', // new (owner answer Q1)
  'common.loading': 'Loading…',

  // M2: photos (prototype ProfilePage, PhotoButton)
  'photo.add': 'Add a photo',
  'photo.change': 'Change photo',
  'photo.uploading': 'Uploading…',
  'photo.remove': 'Remove',
  'cover.add': 'Add cover or logo',
  'cover.change': 'Change cover',
  'cover.remove': 'Remove cover',
  'toast.cover': 'Cover picture updated',
  'toast.avatar': 'Profile picture updated',
  'err.notImage': 'This file is not a photo. Use a JPEG, PNG or WebP picture.', // new
  'err.tooLarge': 'This photo is too large. Use one under 8 MB.', // new
  'err.quota': 'You have no photo space left. Remove some photos first.', // new
  'err.uploadRate': 'Too many photos at once. Please wait a while and try again.', // new

  // M2: workshop (prototype Workshop, PieceSheet)
  'ws.edit': 'Edit workshop',
  'ws.recommend': 'Recommend to a friend',
  'ws.hint': 'Add a photo and a cover so clients recognise you. Tap the pencil.',
  'ws.message': 'Message',
  'ws.call': 'Call',
  'shelf.make': 'What I make',
  'shelf.ready': 'Ready to buy',
  'shelf.material': 'Materials', // new (P18); shortened 2026-12-06 so the three tabs fit on one line
  'ws.add': 'Add', // new (FB-T3)
  'ws.addPiece': 'Add a piece',
  'ws.madeToMeasure': 'Made to measure',
  'ws.empty': 'No pieces on this shelf yet.',
  'piece.kicker.material': 'Material in stock', // new
  'piece.askReserve': 'Ask {name} to reserve it',
  'piece.askAbout': 'Ask {name} about this',
  'piece.edit': 'Edit', // new (P6)
  'piece.remove': 'Remove from workshop',
  'toast.removed': 'Removed',
  'piece.sizes': 'Sizes', // new (AD-33)
  'piece.sold': 'sold', // new
  'piece.front': 'Front', // new
  'piece.back': 'Back', // new
  'piece.photos': 'Photos of {name}', // new
  'unit.yard': 'per yard', // new (owner answer Q9)
  'unit.metre': 'per metre',
  'unit.piece': 'per piece',

  // M2: size tag (AD-33)
  'size.title': 'Size {size}',
  'size.women': "Women's sizes",
  'size.men': "Men's sizes",
  'size.note': 'The body measurements this size is made for (US standard size chart).',
  'code.bust_girth': 'Bust',
  'code.chest_girth': 'Chest',
  'code.waist_girth': 'Waist',
  'code.hip_girth': 'Hips',
  'code.neck_girth': 'Neck',

  // M2: add / edit a piece (prototype AddPieceSheet)
  'form.addTitle': 'Add a piece',
  'form.editTitle': 'Edit this piece', // new
  'form.shelf.make': 'I can make this',
  'form.shelf.ready': 'Ready to buy',
  'form.shelf.material': 'Material', // new
  'form.photo': 'Add a photo',
  'form.backPhoto': 'Back photo', // new (FB-T6)
  'form.type': 'Type of garment', // new (P20)
  'form.typePick': 'Choose…',
  'form.suggest': 'Suggest a type', // new (owner answer Q6)
  'form.suggestTitle': 'Suggest a type of garment',
  'form.suggestHint':
    'If your garment is not in the list, choose Traditional wear for now and give its real name in the piece name. Tell us the type you need and we will look at adding it.',
  'form.suggestSend': 'Send',
  'toast.suggested': 'Thank you. We will look at it.',
  'form.name': 'Name',
  'form.namePh': 'Kaba and slit',
  'form.materialPh': 'Wax print, 6 yards', // new
  'form.desc': 'Description',
  'form.descPh': 'Fabric, fit, how long it takes',
  'form.price': 'Price',
  'form.pricePh': '15000',
  'form.currencyHint': 'Add your country in your profile and prices show your currency.',
  'form.sizes': 'Sizes', // new (AD-33)
  'form.sizedFor': 'Sized for',
  'form.women': 'Women',
  'form.men': 'Men',
  'form.soldTitle': 'Sold', // new (P6)
  'form.soldHint': 'Tick the sizes you have sold.',
  'form.save': 'Put it in the workshop',
  'form.saveEdit': 'Save changes',
  'err.pieceName': 'Give the piece a name.',
  'err.piecePrice': 'Add a price for pieces that are ready to buy.',
  'err.pieceSizes': 'Choose at least one size.',
  'err.pieceType': 'Choose the type of garment.',
  'err.materialPhoto': 'Add a photo of the material.',
  'toast.added': 'Added to your workshop',
  'toast.saved': 'Saved',

  // M2: recommend (prototype RecommendSheet)
  'rec.title': 'Recommend {first}',
  'rec.body': 'Send {name} to a friend or family member.',
  'rec.text': 'I recommend {name}{where} for tailoring. Have a look on Stitch Connect: {link}',
  'rec.in': ' in {where}',
  'rec.copy': 'Copy link',
  'rec.more': 'More',
  'toast.copied': 'Link copied',
  'toast.copyFail': 'Could not copy. Try WhatsApp or SMS.',

  // M2: find a tailor (prototype Tailors)
  'find.hi': 'Hi {name}',
  'find.title': 'Find your tailor',
  'find.search': 'Search a style, like kaba, or a tailor',
  'find.clear': 'Clear search',
  'find.where': 'Where',
  'find.anywhere': 'Anywhere',
  'find.in': 'In {place}',
  'find.style': 'Specialisation',
  'find.allStyles': 'All styles',
  'find.searching': 'Searching every workshop…',
  'find.finding': 'Finding tailors…',
  'find.pieces': '{n} pieces for “{q}”',
  'find.piece': '1 piece for “{q}”',
  'find.noPieces': 'No pieces called “{q}” yet',
  'find.tailors': 'Tailors',
  'find.noResults': 'Try another word, or message a tailor and describe what you want. Many make styles they have not posted yet.',
  'find.new': 'New',
  'find.nearYou': 'near you',
  'find.settingUp': 'No pieces yet. You can already send a message.',
  'find.noMatch': 'No tailors match. Try a wider area or another style.',
  'find.none': 'No tailors yet.',
  'find.elsewhere': 'Elsewhere', // new (FB-C1)
  'continent.AF': 'Africa',
  'continent.EU': 'Europe',
  'continent.AS': 'Asia',
  'continent.NA': 'North America',
  'continent.SA': 'South America',
  'continent.OC': 'Oceania',
  'continent.AN': 'Antarctica',

  'notFound.title': 'Page not found',
  'notFound.body': 'This page does not exist or has moved.',
  'notFound.back': 'Back to home',
} as const

export type MessageKey = keyof typeof en
export type Messages = Record<MessageKey, string>
