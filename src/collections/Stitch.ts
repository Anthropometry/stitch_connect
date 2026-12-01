import type { CollectionConfig, GlobalConfig } from 'payload'

// Stitch Connect app data. The public app never talks to these collections
// directly: every read and write goes through src/app/api/stitch/route.ts,
// which checks who is signed in. Only CMS admins get direct access here.

const group = 'Stitch Connect'

const adminOnly: CollectionConfig['access'] = {
  read: ({ req }) => Boolean(req.user),
  create: ({ req }) => Boolean(req.user),
  update: ({ req }) => Boolean(req.user),
  delete: ({ req }) => Boolean(req.user),
}

export const StitchAccounts: CollectionConfig = {
  slug: 'stitch-accounts',
  labels: { singular: 'Account', plural: 'Accounts' },
  admin: {
    group,
    useAsTitle: 'name',
    defaultColumns: ['name', 'role', 'phone', 'studio', 'language', 'createdAt'],
  },
  access: adminOnly,
  fields: [
    {
      name: 'role',
      type: 'select',
      required: true,
      options: [
        { label: 'Client', value: 'client' },
        { label: 'Tailor', value: 'tailor' },
      ],
    },
    { name: 'name', type: 'text', required: true },
    { name: 'phone', type: 'text', required: true, unique: true, index: true },
    { name: 'pinHash', type: 'text', hidden: true },
    { name: 'language', type: 'text', defaultValue: 'en' },
    { name: 'studio', type: 'text' },
    { name: 'location', type: 'text' },
    { name: 'craft', type: 'text' },
    { name: 'bio', type: 'textarea' },
    { name: 'tone', type: 'text' },
    { name: 'avatar', type: 'upload', relationTo: 'media' },
    { name: 'cover', type: 'upload', relationTo: 'media' },
    // Web addresses of the two pictures, kept so lists can show them without extra lookups.
    { name: 'avatarUrl', type: 'text', admin: { readOnly: true } },
    { name: 'coverUrl', type: 'text', admin: { readOnly: true } },
    { name: 'phoneVerified', type: 'checkbox', defaultValue: false },
    { name: 'hasPin', type: 'checkbox', defaultValue: false },
    // Where they are. Tailors: where the shop is. Country is the ISO code, e.g. GH.
    { name: 'country', type: 'text', index: true },
    { name: 'region', type: 'text' },
    { name: 'city', type: 'text' },
    { name: 'area', type: 'text' },
    // Tailors: what they specialise in, joined with " | ".
    { name: 'specialties', type: 'text' },
    // Clients: which set of measurements applies (female or male).
    { name: 'gender', type: 'text' },
    // Clients a tailor added at the shop. They can claim the account later by signing up with the same number.
    { name: 'walkIn', type: 'checkbox', defaultValue: false },
    { name: 'addedBy', type: 'relationship', relationTo: 'stitch-accounts' },
  ],
}

export const StitchSessions: CollectionConfig = {
  slug: 'stitch-sessions',
  labels: { singular: 'Session', plural: 'Sessions' },
  admin: { group, hidden: true },
  access: adminOnly,
  fields: [
    { name: 'token', type: 'text', required: true, unique: true, index: true },
    {
      name: 'account',
      type: 'relationship',
      relationTo: 'stitch-accounts',
      required: true,
      index: true,
    },
    // Set when the session was opened with a WhatsApp code, so a forgotten PIN can be replaced.
    { name: 'viaCodeAt', type: 'date' },
  ],
}

// Phone checks for sign up, PIN reset and number change (WhatsApp message in, or SMS code out).
export const StitchCodes: CollectionConfig = {
  slug: 'stitch-codes',
  labels: { singular: 'Phone code', plural: 'Phone codes' },
  admin: { group, hidden: true },
  access: adminOnly,
  fields: [
    { name: 'phone', type: 'text', required: true, index: true },
    { name: 'purpose', type: 'text', required: true },
    { name: 'codeHash', type: 'text' },
    { name: 'provider', type: 'text' },
    { name: 'expiresAt', type: 'date', required: true },
    { name: 'attempts', type: 'number', defaultValue: 0 },
    { name: 'proofHash', type: 'text', index: true },
    { name: 'proofExpiresAt', type: 'date' },
    { name: 'confirmedAt', type: 'date' },
    { name: 'used', type: 'checkbox', defaultValue: false },
  ],
}

// What each client wants from a tailor, pulled out of their messages.
export const StitchBriefs: CollectionConfig = {
  slug: 'stitch-briefs',
  labels: { singular: 'Client brief', plural: 'Client briefs' },
  admin: {
    group,
    useAsTitle: 'summary',
    defaultColumns: ['summary', 'client', 'tailor', 'deadline', 'status', 'updatedAt'],
  },
  access: adminOnly,
  fields: [
    {
      name: 'tailor',
      type: 'relationship',
      relationTo: 'stitch-accounts',
      required: true,
      index: true,
    },
    {
      name: 'client',
      type: 'relationship',
      relationTo: 'stitch-accounts',
      required: true,
      index: true,
    },
    { name: 'summary', type: 'text' },
    { name: 'deadline', type: 'text' },
    { name: 'status', type: 'text', defaultValue: 'new' },
    { name: 'statusAt', type: 'date' },
    { name: 'extracted', type: 'json' },
    { name: 'edits', type: 'json' },
    { name: 'engine', type: 'text' },
    { name: 'lastMessageAt', type: 'text' },
    // walk-in (added at the shop) or virtual (found the tailor in the app)
    { name: 'origin', type: 'text', defaultValue: 'virtual' },
    { name: 'consentAt', type: 'date' },
    { name: 'consentAnonymous', type: 'checkbox', defaultValue: false },
    // The workshop piece the client last asked about.
    { name: 'piece', type: 'relationship', relationTo: 'stitch-pieces' },
  ],
}

export const StitchPieces: CollectionConfig = {
  slug: 'stitch-pieces',
  labels: { singular: 'Workshop piece', plural: 'Workshop pieces' },
  admin: {
    group,
    useAsTitle: 'name',
    defaultColumns: ['name', 'tailor', 'shelf', 'price', 'createdAt'],
  },
  access: adminOnly,
  fields: [
    {
      name: 'tailor',
      type: 'relationship',
      relationTo: 'stitch-accounts',
      required: true,
      index: true,
    },
    {
      name: 'shelf',
      type: 'select',
      required: true,
      defaultValue: 'make',
      options: [
        { label: 'What I make', value: 'make' },
        { label: 'Ready to buy', value: 'ready' },
      ],
    },
    { name: 'name', type: 'text', required: true },
    { name: 'about', type: 'textarea' },
    { name: 'price', type: 'text' },
    { name: 'image', type: 'upload', relationTo: 'media' },
    { name: 'tone', type: 'text' },
  ],
}

export const StitchMeasurements: CollectionConfig = {
  slug: 'stitch-measurements',
  labels: { singular: 'Measurement', plural: 'Measurements' },
  admin: {
    group,
    useAsTitle: 'label',
    defaultColumns: ['label', 'owner', 'source', 'addedBy', 'createdAt'],
  },
  access: adminOnly,
  fields: [
    {
      name: 'owner',
      type: 'relationship',
      relationTo: 'stitch-accounts',
      required: true,
      index: true,
    },
    { name: 'addedBy', type: 'relationship', relationTo: 'stitch-accounts' },
    {
      name: 'sharedWith',
      type: 'relationship',
      relationTo: 'stitch-accounts',
      hasMany: true,
      index: true,
    },
    { name: 'label', type: 'text', required: true },
    {
      name: 'source',
      type: 'select',
      required: true,
      options: [
        { label: 'Camera', value: 'camera' },
        { label: 'Uploaded file', value: 'upload' },
        { label: 'Entered by hand', value: 'manual' },
        { label: 'Taken by tailor', value: 'tailor' },
      ],
    },
    { name: 'height', type: 'number' },
    { name: 'values', type: 'json' },
    { name: 'notes', type: 'textarea' },
    { name: 'file', type: 'upload', relationTo: 'media' },
    // How the numbers were taken: camera, manual or upload.
    { name: 'method', type: 'text' },
  ],
}

export const StitchMessages: CollectionConfig = {
  slug: 'stitch-messages',
  labels: { singular: 'Message', plural: 'Messages' },
  admin: { group, defaultColumns: ['client', 'tailor', 'kind', 'text', 'createdAt'] },
  access: adminOnly,
  fields: [
    {
      name: 'client',
      type: 'relationship',
      relationTo: 'stitch-accounts',
      required: true,
      index: true,
    },
    {
      name: 'tailor',
      type: 'relationship',
      relationTo: 'stitch-accounts',
      required: true,
      index: true,
    },
    { name: 'from', type: 'relationship', relationTo: 'stitch-accounts', required: true },
    {
      name: 'kind',
      type: 'select',
      required: true,
      defaultValue: 'text',
      options: [
        { label: 'Text', value: 'text' },
        { label: 'File', value: 'file' },
        { label: 'Voice note', value: 'voice' },
        { label: 'Measurement', value: 'measurement' },
      ],
    },
    { name: 'text', type: 'textarea' },
    { name: 'lang', type: 'text' },
    { name: 'file', type: 'upload', relationTo: 'media' },
    { name: 'fileName', type: 'text' },
    { name: 'duration', type: 'number' },
    { name: 'measurement', type: 'relationship', relationTo: 'stitch-measurements' },
    // A workshop piece the message is about (shown above the text, like a status reply).
    { name: 'piece', type: 'relationship', relationTo: 'stitch-pieces' },
    // Set for messages the app writes, e.g. "recommend".
    { name: 'system', type: 'text' },
  ],
}

export const StitchCollections = [
  StitchAccounts,
  StitchSessions,
  StitchCodes,
  StitchBriefs,
  StitchPieces,
  StitchMeasurements,
  StitchMessages,
]

// Settings for sign-up and PIN-reset codes: WhatsApp (free, via Meta) and SMS (paid, via Arkesel).
// Only CMS admins can read or change these. They can also be set as app secrets:
// APP_WHATSAPP_NUMBER, APP_WHATSAPP_VERIFY_TOKEN, APP_WHATSAPP_APP_SECRET, APP_META_PHONE_NUMBER_ID,
// APP_META_ACCESS_TOKEN, APP_ARKESEL_API_KEY and APP_ARKESEL_SENDER_ID.
export const StitchSettings: GlobalConfig = {
  slug: 'stitch-settings',
  label: 'Stitch Connect settings',
  admin: { group },
  access: { read: ({ req }) => Boolean(req.user), update: ({ req }) => Boolean(req.user) },
  fields: [
    {
      type: 'collapsible',
      label: 'WhatsApp verification codes',
      admin: {
        description:
          'Sign-up, forgot-PIN and number-change codes are sent to the person on WhatsApp through the Meta WhatsApp Cloud API. Values set in the environment (WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_BUSINESS_ACCOUNT_ID, WHATSAPP_ACCESS_TOKEN) are used first; otherwise the values below.',
      },
      fields: [
        {
          name: 'metaPhoneNumberId',
          type: 'text',
          label: 'Phone number ID',
          admin: { description: 'Meta → WhatsApp → API Setup → Phone number ID.' },
        },
        {
          name: 'whatsappBusinessAccountId',
          type: 'text',
          label: 'WhatsApp Business Account ID',
          admin: {
            description:
              'Meta → WhatsApp → API Setup → WhatsApp Business Account ID. Used to create the code message template.',
          },
        },
        {
          name: 'metaAccessToken',
          type: 'text',
          label: 'Access token',
          admin: {
            description:
              'Use a permanent System User token (Meta Business settings → System users). Temporary tokens stop working after about 24 hours. Keep this secret.',
          },
        },
        {
          name: 'metaTemplateName',
          type: 'text',
          label: 'Code template name',
          defaultValue: 'stitch_connect_code',
          admin: {
            description:
              'An Authentication template with a "Copy code" button. If it does not exist, the app creates it the first time a code is sent; Meta usually approves it within minutes.',
          },
        },
        {
          name: 'metaTemplateLanguage',
          type: 'text',
          label: 'Template language',
          defaultValue: 'en_US',
        },
        {
          name: 'whatsappLastError',
          type: 'text',
          label: 'Last sending problem',
          admin: {
            readOnly: true,
            description:
              'Filled in automatically when a code could not be sent, and cleared once codes send again.',
          },
        },
        // Earlier set-up where people messaged the business. Not used for codes any more.
        { name: 'whatsappNumber', type: 'text', admin: { hidden: true } },
        { name: 'whatsappVerifyToken', type: 'text', admin: { hidden: true } },
        { name: 'whatsappAppSecret', type: 'text', admin: { hidden: true } },
      ],
    },
    // SMS codes through Arkesel (not used by the app at the moment).
    { name: 'arkeselApiKey', type: 'text', admin: { hidden: true } },
    { name: 'arkeselSenderId', type: 'text', admin: { hidden: true } },
    // Older settings, kept so saved data is not lost. Not used any more.
    { name: 'twilioAccountSid', type: 'text', admin: { hidden: true } },
    { name: 'twilioAuthToken', type: 'text', admin: { hidden: true } },
    { name: 'twilioVerifyServiceSid', type: 'text', admin: { hidden: true } },
    {
      name: 'whatsappProvider',
      type: 'select',
      defaultValue: 'test',
      admin: { hidden: true },
      options: [
        { label: 'Test mode (show the code on screen)', value: 'test' },
        { label: 'Twilio Verify (WhatsApp channel)', value: 'twilio' },
        { label: 'Meta WhatsApp Cloud API', value: 'meta' },
      ],
    },
  ],
}
