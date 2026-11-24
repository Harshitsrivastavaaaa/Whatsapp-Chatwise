// Shared page state and element references. Loaded first; these scripts share one scope.

let appConfig = null;
let activeContactTab = 'blacklist';
let currentBulkStatus = null;
let cachedTemplates = [];
let allActivityLogs = [];
let activeLogFilter = 'all';

// --- DOM References ---
const dynamicIsland = document.getElementById('dynamicIsland');
const islandDot = document.getElementById('islandDot');
const islandStatusText = document.getElementById('islandStatusText');
const themeToggleBtn = document.getElementById('themeToggleBtn');
const themeIconSun = document.getElementById('themeIconSun');
const themeIconMoon = document.getElementById('themeIconMoon');
const themeMeta = document.querySelector('meta[name="color-scheme"]');
const toastEl = document.getElementById('toast');

// Navigation Tabs
const segmentButtons = document.querySelectorAll('.nav-item[data-tab]');
const tabPanes = document.querySelectorAll('.tab-pane');

// Master & Core Controls
const masterEnabledToggle = document.getElementById('masterEnabledToggle');
const rulesCountBadge = document.getElementById('rulesCountBadge');
const dmOnlyToggle = document.getElementById('dmOnlyToggle');
const typingIndicatorToggle = document.getElementById('typingIndicatorToggle');
const defaultDelayInput = document.getElementById('defaultDelayInput');
const manualPauseInput = document.getElementById('manualPauseInput');
const contactCooldownInput = document.getElementById('contactCooldownInput');

// WhatsApp QR / Connection
const qrPlaceholder = document.getElementById('qrPlaceholder');
const qrStatusMessage = document.getElementById('qrStatusMessage');
const qrReadyWrap = document.getElementById('qrReadyWrap');
const qrImage = document.getElementById('qrImage');
const connectedInfo = document.getElementById('connectedInfo');
const connectedName = document.getElementById('connectedName');
const connectedPhone = document.getElementById('connectedPhone');
const refreshQrBtn = document.getElementById('refreshQrBtn');
const logoutBtn = document.getElementById('logoutBtn');

// Rules
const rulesList = document.getElementById('rulesList');
const openAddRuleBtn = document.getElementById('openAddRuleBtn');
const openTemplateLibraryBtn = document.getElementById('openTemplateLibraryBtn');
const templateDialog = document.getElementById('templateDialog');
const templateGrid = document.getElementById('templateGrid');
const closeTemplateDialogBtn = document.getElementById('closeTemplateDialogBtn');

const ruleDialog = document.getElementById('ruleDialog');
const closeDialogBtn = document.getElementById('closeDialogBtn');
const cancelRuleBtn = document.getElementById('cancelRuleBtn');
const ruleModalForm = document.getElementById('ruleModalForm');
const ruleIdInput = document.getElementById('ruleIdInput');
const ruleNameInput = document.getElementById('ruleNameInput');
const ruleMatchTypeInput = document.getElementById('ruleMatchTypeInput');
const ruleCooldownInput = document.getElementById('ruleCooldownInput');
const ruleDelayInput = document.getElementById('ruleDelayInput');
const ruleKeywordsInput = document.getElementById('ruleKeywordsInput');
const ruleReplyInput = document.getElementById('ruleReplyInput');
const rulePreviewBubbleText = document.getElementById('rulePreviewBubbleText');

// Away Mode
const awayEnabledToggle = document.getElementById('awayEnabledToggle');
const awayScheduleToggle = document.getElementById('awayScheduleToggle');
const scheduleTimeRow = document.getElementById('scheduleTimeRow');
const awayStartTime = document.getElementById('awayStartTime');
const awayEndTime = document.getElementById('awayEndTime');
const awayCooldown = document.getElementById('awayCooldown');
const awayMessageText = document.getElementById('awayMessageText');
const awayBubblePreviewText = document.getElementById('awayBubblePreviewText');
const awayForm = document.getElementById('awayForm');
const resetCooldownsBtn = document.getElementById('resetCooldownsBtn');

// Away Presets
const presetNightBtn = document.getElementById('presetNightBtn');
const presetMeetingBtn = document.getElementById('presetMeetingBtn');
const presetVacationBtn = document.getElementById('presetVacationBtn');
const presetAlwaysAwayBtn = document.getElementById('presetAlwaysAwayBtn');

// Contacts
const contactFilterMode = document.getElementById('contactFilterMode');
const tabBlacklistBtn = document.getElementById('tabBlacklistBtn');
const tabWhitelistBtn = document.getElementById('tabWhitelistBtn');
const blacklistCount = document.getElementById('blacklistCount');
const whitelistCount = document.getElementById('whitelistCount');
const addContactForm = document.getElementById('addContactForm');
const contactPhoneInput = document.getElementById('contactPhoneInput');
const contactLabelInput = document.getElementById('contactLabelInput');
const contactItemsList = document.getElementById('contactItemsList');

// Logs & Filters
const waChatFeedList = document.getElementById('waChatFeedList');
const clearLogsBtn = document.getElementById('clearLogsBtn');
const filterPills = document.querySelectorAll('.filter-pill');
const logSearchInput = document.getElementById('logSearchInput');

// Bulk Campaign Elements
const bulkCampaignForm = document.getElementById('bulkCampaignForm');
const campaignNameInput = document.getElementById('campaignNameInput');
const bulkRecipientsInput = document.getElementById('bulkRecipientsInput');
const bulkRecipientsParsedCount = document.getElementById('bulkRecipientsParsedCount');
const loadSampleContactsBtn = document.getElementById('loadSampleContactsBtn');
const bulkCsvFileInput = document.getElementById('bulkCsvFileInput');
const bulkImportNote = document.getElementById('bulkImportNote');
const bulkImageDrop = document.getElementById('bulkImageDrop');
const bulkImageInput = document.getElementById('bulkImageInput');
const bulkImageChosen = document.getElementById('bulkImageChosen');
const bulkImageThumb = document.getElementById('bulkImageThumb');
const bulkImageName = document.getElementById('bulkImageName');
const bulkImageSize = document.getElementById('bulkImageSize');
const bulkImageRemoveBtn = document.getElementById('bulkImageRemoveBtn');
const bulkImageError = document.getElementById('bulkImageError');
const bulkPreviewImage = document.getElementById('bulkPreviewImage');
const countryCodeBar = document.getElementById('countryCodeBar');
const knowledgeList = document.getElementById('knowledgeList');
const knowledgeForm = document.getElementById('knowledgeForm');
const knowledgeEditId = document.getElementById('knowledgeEditId');
const knowledgeTitleInput = document.getElementById('knowledgeTitleInput');
const knowledgeContentInput = document.getElementById('knowledgeContentInput');
const knowledgeSaveBtn = document.getElementById('knowledgeSaveBtn');
const knowledgeCancelBtn = document.getElementById('knowledgeCancelBtn');
const knowledgeNote = document.getElementById('knowledgeNote');
const knowledgeModeHint = document.getElementById('knowledgeModeHint');
const knowledgeCountBadge = document.getElementById('knowledgeCountBadge');
const knowledgeFileInput = document.getElementById('knowledgeFileInput');
const knowledgeTestForm = document.getElementById('knowledgeTestForm');
const knowledgeTestInput = document.getElementById('knowledgeTestInput');
const knowledgeTestBtn = document.getElementById('knowledgeTestBtn');
const knowledgeTestResult = document.getElementById('knowledgeTestResult');
const knowledgeTestSources = document.getElementById('knowledgeTestSources');
const countryCodeStatus = document.getElementById('countryCodeStatus');
const countryCodeSelect = document.getElementById('countryCodeSelect');
const countryCodeApplyBtn = document.getElementById('countryCodeApplyBtn');
const countryCodeDone = document.getElementById('countryCodeDone');
const countryCodeDoneText = document.getElementById('countryCodeDoneText');
const countryCodeUndoBtn = document.getElementById('countryCodeUndoBtn');
const bulkTemplateInput = document.getElementById('bulkTemplateInput');
const bulkPreviewText = document.getElementById('bulkPreviewText');
const bulkPreviewTime = document.getElementById('bulkPreviewTime');
const bulkMinDelay = document.getElementById('bulkMinDelay');
const bulkMaxDelay = document.getElementById('bulkMaxDelay');
const bulkTypingToggle = document.getElementById('bulkTypingToggle');
const bulkBatchPauseToggle = document.getElementById('bulkBatchPauseToggle');
const bulkDryRunToggle = document.getElementById('bulkDryRunToggle');

const startBulkBtn = document.getElementById('startBulkBtn');
const pauseBulkBtn = document.getElementById('pauseBulkBtn');
const resumeBulkBtn = document.getElementById('resumeBulkBtn');
const stopBulkBtn = document.getElementById('stopBulkBtn');

const bulkProgressStatus = document.getElementById('bulkProgressStatus');
const bulkProgressPercent = document.getElementById('bulkProgressPercent');
const bulkProgressFill = document.getElementById('bulkProgressFill');
const metricTotal = document.getElementById('metricTotal');
const metricSent = document.getElementById('metricSent');
const metricFailed = document.getElementById('metricFailed');
const metricPending = document.getElementById('metricPending');
const bulkLiveStatusBanner = document.getElementById('bulkLiveStatusBanner');
const bulkLiveStatusText = document.getElementById('bulkLiveStatusText');
const bulkLogsStream = document.getElementById('bulkLogsStream');
const clearBulkLogsBtn = document.getElementById('clearBulkLogsBtn');
const exportBulkCsvBtn = document.getElementById('exportBulkCsvBtn');

// Stats, Banners & Rule Tester
const statReplied = document.getElementById('statReplied');
const statSkipped = document.getElementById('statSkipped');
const statRules = document.getElementById('statRules');
const statAway = document.getElementById('statAway');
const serverOfflineBanner = document.getElementById('serverOfflineBanner');
const awayLiveStatus = document.getElementById('awayLiveStatus');
const awayDirtyHint = document.getElementById('awayDirtyHint');
const ruleKeywordsError = document.getElementById('ruleKeywordsError');
const ruleTestInput = document.getElementById('ruleTestInput');
const ruleTestResult = document.getElementById('ruleTestResult');

// AI Assistant
const draftsList = document.getElementById('draftsList');
const draftsCountBadge = document.getElementById('draftsCountBadge');
const aiModeSelect = document.getElementById('aiModeSelect');
const aiModeHint = document.getElementById('aiModeHint');
const aiModelSelect = document.getElementById('aiModelSelect');
const aiStatusText = document.getElementById('aiStatusText');
const aiForm = document.getElementById('aiForm');
const aiPersonaInput = document.getElementById('aiPersonaInput');
const aiKnowledgeInput = document.getElementById('aiKnowledgeInput');
const aiDirtyHint = document.getElementById('aiDirtyHint');
const aiTestForm = document.getElementById('aiTestForm');
const aiTestInput = document.getElementById('aiTestInput');
const aiTestBtn = document.getElementById('aiTestBtn');
const aiTestResult = document.getElementById('aiTestResult');

// Overview dashboard
const pageTitle = document.getElementById('pageTitle');
const pageSubtitle = document.getElementById('pageSubtitle');
const sidebarToggleBtn = document.getElementById('sidebarToggleBtn');
const sidebarScrim = document.getElementById('sidebarScrim');
const sidebarDot = document.getElementById('sidebarDot');
const sidebarAccountName = document.getElementById('sidebarAccountName');
const sidebarAccountSub = document.getElementById('sidebarAccountSub');
const activityChart = document.getElementById('activityChart');
const chartLegend = document.getElementById('chartLegend');
const activityTable = document.getElementById('activityTable');
const attentionList = document.getElementById('attentionList');
const recentList = document.getElementById('recentList');

const liveUnreadBadge = document.getElementById('liveUnreadBadge');
const liveChip = document.getElementById('liveChip');
const aiWorkingPill = document.getElementById('aiWorkingPill');
const commandPalette = document.getElementById('commandPalette');
const commandInput = document.getElementById('commandInput');
const commandList = document.getElementById('commandList');

const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let bulkRestriction = null;
let bulkProgress = null;
let activeResumeId = null;
let safetyRefreshTimer = null;

let awayFormDirty = false;
let aiFormDirty = false;
let lastStatus = null;
let logsLoaded = false;
let chartRange = 7;
let chartShouldAnimate = true;
const hiddenSeries = new Set();
let newestLogId = null;
let liveUnread = 0;
let currentDrafts = [];
let aiModels = [];
// Text you've typed into a draft, keyed by draft id and version so a newer draft isn't hidden
const draftEdits = new Map();
