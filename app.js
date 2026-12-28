/**
 * 启蒙星球
 * 科目化题库 + 系统中文/美式英语语音 + 自适应练习
 */
'use strict';

var appData = null;
var currentModuleIndex = 0;
var currentQuestionIndex = 0;
var selectedVoice = null;
var selectedVoiceLocale = 'zh-CN';
var voices = [];
var voiceEnabled = true;
var autoNextTimer = null;
var studyTimer = null;
var deferredInstallPrompt = null;
var practiceSession = null;
var lastAdaptiveNote = '';
var staticVoiceAssets = {};

var STORAGE_KEY = 'star_sprout_grade1_progress_v2';
var LEGACY_STORAGE_KEYS = ['star_sprout_grade1_progress_v1', 'qimeng_planet_subject_progress_v1'];
var INTRO_SEEN_KEY = 'qimeng_planet_intro_seen_v1';
var progress = {
  stars: 0,
  correct: 0,
  wrong: 0,
  studyTime: 0,
  dailyDate: '',
  dailyCorrect: 0,
  answered: {},
  usedQuestionIds: {},
  masteryByModule: {},
  rewardImages: {},
  exchangeLog: [],
  wrongBank: []
};

var moduleIconMap = {
  chinese: './assets/subject-chinese.svg',
  math: './assets/subject-math.svg',
  science: './assets/subject-science.svg'
};

var el = {};

function $(id) {
  return document.getElementById(id);
}

function bindElements() {
  el.introCard = $('intro-card');
  el.introDismiss = $('intro-dismiss');
  el.moduleList = $('module-list');
  el.moduleKicker = $('module-kicker');
  el.moduleTitle = $('module-title');
  el.moduleDesc = $('module-desc');
  el.topicChips = $('topic-chips');
  el.questionTopic = $('question-topic');
  el.questionCard = $('question-card');
  el.questionCount = $('question-count');
  el.visualEmoji = $('visual-emoji');
  el.visualText = $('visual-text');
  el.questionTitle = $('question-title');
  el.questionPrompt = $('question-prompt');
  el.optionList = $('option-list');
  el.feedback = $('feedback');
  el.speakModuleBtn = $('speak-module-btn');
  el.speakQuestionBtn = $('speak-question-btn');
  el.prevQuestionBtn = $('prev-question-btn');
  el.nextQuestionBtn = $('next-question-btn');
  el.voiceSelect = $('voice-select');
  el.voicePreviewBtn = $('voice-preview-btn');
  el.audioFile = $('question-audio-file');
  el.removeAudio = $('remove-question-audio');
  el.audioStatus = $('audio-status');
  el.voiceToggle = $('voice-toggle');
  el.voiceToggleIcon = $('voice-toggle-icon');
  el.voiceToggleText = $('voice-toggle-text');
  el.achievementToggle = $('achievement-toggle');
  el.parentModal = $('parent-modal');
  el.parentBackdrop = $('parent-backdrop');
  el.parentClose = $('parent-close');
  el.parentView = $('parent-view');
  el.installBtn = $('install-btn');
  el.installHint = $('install-hint');
  el.progressStars = $('progress-stars');
  el.progressCorrect = $('progress-correct');
  el.progressWrong = $('progress-wrong');
  el.progressTime = $('progress-time');
  el.parentSummary = $('parent-summary');
  el.exchangeMessage = $('exchange-message');
  el.exchangeList = $('exchange-list');
  el.exchangeBalance = $('exchange-balance');
  el.sidebarPoints = $('sidebar-points');
  el.dailyProgress = $('daily-progress');
  el.dailyBar = $('daily-bar');
  el.precisionSummary = $('precision-summary');
  el.precisionTags = $('precision-tags');
  el.precisionLevel = $('precision-level');
  el.precisionStatus = $('precision-status');
  el.bankUpdateLine = $('bank-update-line');
  el.aiPracticeBtn = $('ai-practice-btn');
  el.exchangeLog = $('exchange-log');
  el.customReward = $('custom-reward');
  el.customCost = $('custom-cost');
  el.customExchangeBtn = $('custom-exchange-btn');
  el.wrongBank = $('wrong-bank');
}

function readProgress() {
  try {
    var raw = localStorage.getItem(STORAGE_KEY);
    var migrated = false;
    if (!raw) {
      for (var i = 0; i < LEGACY_STORAGE_KEYS.length; i += 1) {
        raw = localStorage.getItem(LEGACY_STORAGE_KEYS[i]);
        if (raw) { migrated = true; break; }
      }
    }
    if (!raw) return;
    var saved = JSON.parse(raw);
    progress.stars = Number(saved.stars) || 0;
    progress.correct = Number(saved.correct) || 0;
    progress.wrong = Number(saved.wrong) || 0;
    progress.studyTime = Number(saved.studyTime) || 0;
    progress.dailyDate = migrated ? '' : (saved.dailyDate || '');
    progress.dailyCorrect = migrated ? 0 : (Number(saved.dailyCorrect) || 0);
    progress.answered = migrated ? {} : (saved.answered || {});
    progress.usedQuestionIds = migrated ? {} : (saved.usedQuestionIds || {});
    progress.masteryByModule = migrated ? {} : (saved.masteryByModule || {});
    progress.rewardImages = migrated ? {} : (saved.rewardImages || {});
    progress.exchangeLog = Array.isArray(saved.exchangeLog) ? saved.exchangeLog : [];
    progress.wrongBank = migrated ? [] : (Array.isArray(saved.wrongBank) ? saved.wrongBank : []);
    if (migrated) saveProgress();
  } catch (error) {
    console.warn('读取进度失败：', error);
  }
}

function saveProgress() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch (error) {
    console.warn('保存进度失败：', error);
  }
}

function updateParentStats() {
  if (el.progressStars) el.progressStars.textContent = progress.stars;
  if (el.progressCorrect) el.progressCorrect.textContent = progress.correct;
  if (el.progressWrong) el.progressWrong.textContent = progress.wrong;
  if (el.progressTime) el.progressTime.textContent = formatTime(progress.studyTime);
  if (el.sidebarPoints) el.sidebarPoints.textContent = progress.stars;
  if (el.exchangeBalance) el.exchangeBalance.textContent = progress.stars;
  updateAchievementRing();
  renderExchangeLog();
  renderWrongBank();
  updatePrecisionPlan();
  if (el.parentSummary) {
    if (progress.correct + progress.wrong === 0) {
      el.parentSummary.textContent = '还没有答题记录。可以从孩子感兴趣的科目开始，答对一题就获得 1 积分。';
    } else {
      el.parentSummary.textContent = '累计答对 ' + progress.correct + ' 题，获得 ' + progress.stars + ' 积分；错题会整理成下一轮练习建议。';
    }
  }
}

function updateAchievementRing() {
  var todayCount = progress.dailyCorrect || 0;
  if (el.dailyProgress) el.dailyProgress.textContent = todayCount + ' / ' + (appData && appData.dailyTarget || 10);
  if (el.dailyBar) el.dailyBar.style.width = Math.min(100, todayCount / (appData && appData.dailyTarget || 10) * 100) + '%';
}

function renderExchangeLog() {
  if (!el.exchangeLog) return;
  el.exchangeLog.innerHTML = '';
  if (!progress.exchangeLog || progress.exchangeLog.length === 0) {
    var empty = document.createElement('li');
    empty.textContent = '暂无兑换记录';
    el.exchangeLog.appendChild(empty);
    return;
  }
  progress.exchangeLog.slice().reverse().forEach(function(item) {
    var li = document.createElement('li');
    li.textContent = item.time + ' 兑换「' + item.reward + '」，消耗 ' + item.cost + ' 积分';
    el.exchangeLog.appendChild(li);
  });
}

function renderRewards() {
  if (!el.exchangeList) return;
  el.exchangeList.innerHTML = '';
  var rewards = appData && Array.isArray(appData.rewards) ? appData.rewards : [];
  rewards.forEach(function(reward) {
    var card = document.createElement('div');
    card.className = 'exchange-item';
    var photo = document.createElement('div');
    photo.className = 'reward-photo';
    var photoSource = (progress.rewardImages && progress.rewardImages[reward.id]) || reward.image;
    if (photoSource) {
      var image = document.createElement('img');
      image.src = photoSource;
      image.alt = reward.name + '商品照片';
      image.loading = 'lazy';
      image.onerror = function() {
        photo.innerHTML = '';
        var fallback = document.createElement('span');
        fallback.className = 'reward-photo-placeholder';
        fallback.textContent = '商品照片暂不可用';
        photo.appendChild(fallback);
      };
      photo.appendChild(image);
    } else {
      var placeholder = document.createElement('span');
      placeholder.className = 'reward-photo-placeholder';
      placeholder.textContent = '等待添加实拍照片';
      photo.appendChild(placeholder);
    }
    var name = document.createElement('strong');
    name.textContent = reward.name;
    var cost = document.createElement('span');
    cost.className = 'reward-cost';
    cost.textContent = reward.cost + ' 积分';
    var note = document.createElement('small');
    note.textContent = reward.note || '由家长确认';
    var actions = document.createElement('div');
    actions.className = 'reward-actions';
    var redeem = document.createElement('button');
    redeem.type = 'button';
    redeem.className = 'redeem-reward-btn';
    redeem.setAttribute('data-reward', reward.name);
    redeem.setAttribute('data-cost', String(reward.cost));
    redeem.textContent = '兑换';
    redeem.addEventListener('click', function() { redeemReward(redeem); });
    var label = document.createElement('label');
    label.className = 'reward-upload-label';
    label.textContent = '添加实拍';
    var input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.className = 'reward-file-input';
    input.setAttribute('aria-label', '上传' + reward.name + '实拍照片');
    input.addEventListener('change', function(event) { saveRewardPhoto(event.target.files && event.target.files[0], reward.id); });
    label.appendChild(input);
    actions.appendChild(redeem);
    actions.appendChild(label);
    card.appendChild(photo);
    card.appendChild(name);
    card.appendChild(cost);
    card.appendChild(note);
    card.appendChild(actions);
    el.exchangeList.appendChild(card);
  });
}

function saveRewardPhoto(file, rewardId) {
  if (!file) return;
  if (!/^image\//i.test(file.type || '')) {
    if (el.exchangeMessage) {
      el.exchangeMessage.textContent = '请选择图片文件。';
      el.exchangeMessage.className = 'exchange-message warn';
    }
    return;
  }
  var reader = new FileReader();
  reader.onload = function() {
    var image = new Image();
    image.onload = function() {
      var maxSide = 900;
      var scale = Math.min(1, maxSide / Math.max(image.width, image.height));
      var canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      var context = canvas.getContext('2d');
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      try {
        progress.rewardImages[rewardId] = canvas.toDataURL('image/jpeg', 0.76);
        saveProgress();
        renderRewards();
        if (el.exchangeMessage) {
          el.exchangeMessage.textContent = '照片已保存在这台设备的浏览器中。';
          el.exchangeMessage.className = 'exchange-message success';
        }
      } catch (error) {
        if (el.exchangeMessage) {
          el.exchangeMessage.textContent = '照片保存失败，可能是浏览器存储空间不足。';
          el.exchangeMessage.className = 'exchange-message warn';
        }
      }
    };
    image.onerror = function() {
      if (el.exchangeMessage) {
        el.exchangeMessage.textContent = '这张图片无法读取，请换一张常见格式的照片。';
        el.exchangeMessage.className = 'exchange-message warn';
      }
    };
    image.src = reader.result;
  };
  reader.readAsDataURL(file);
}

function renderWrongBank() {
  if (!el.wrongBank) return;
  el.wrongBank.innerHTML = '';
  if (!progress.wrongBank || progress.wrongBank.length === 0) {
    var empty = document.createElement('li');
    empty.textContent = '暂无错题记录';
    el.wrongBank.appendChild(empty);
    return;
  }
  progress.wrongBank.slice().reverse().slice(0, 12).forEach(function(item) {
    var li = document.createElement('li');
    li.innerHTML = '<strong>' + escapeHtml(item.moduleName || '学习') + ' · ' + escapeHtml(item.topic || '重点回看') + '：' + escapeHtml(item.title || item.prompt || '练习') + '</strong>' +
      '<span>再看一遍提示，慢慢想一想</span>';
    el.wrongBank.appendChild(li);
  });
}

function updatePrecisionPlan() {
  if (!el.precisionSummary || !el.precisionTags) return;
  el.precisionTags.innerHTML = '';
  var module = getCurrentModule();
  var level = module ? (Number(progress.masteryByModule[module.id]) || 1) : 1;
  var levelNames = { 1: '基础诊断', 2: '巩固提升', 3: '综合挑战' };
  if (el.precisionLevel) el.precisionLevel.textContent = levelNames[level];
  if (el.aiPracticeBtn) el.aiPracticeBtn.textContent = '开始' + (module ? module.name : '本科学习') + ' · 5题';
  if (el.precisionStatus) el.precisionStatus.textContent = lastAdaptiveNote || '每科先做5题；答对4—5题上调难度，答对0—2题先巩固，3题保持当前层级。';
  if (!module) return;
  var bank = (progress.wrongBank || []).filter(function(item) { return item.moduleId === module.id; });
  var counts = {};
  bank.forEach(function(item) { counts[item.topic || '基础练习'] = (counts[item.topic || '基础练习'] || 0) + 1; });
  var topics = Object.keys(counts).sort(function(a, b) { return counts[b] - counts[a]; });
  el.precisionSummary.textContent = bank.length
    ? module.name + '先做5题。最近需要再练的知识点是「' + topics[0] + '」，本轮会优先安排相关练习。'
    : module.name + '先做5题诊断，系统按知识点与答题结果调整下一轮难度。';
  [levelNames[level], topics[0] || '知识点覆盖', bank.length ? bank.length + ' 项待巩固' : '题库轮换中'].forEach(function(label) {
    var tag = document.createElement('span');
    tag.className = 'precision-tag';
    tag.textContent = label;
    el.precisionTags.appendChild(tag);
  });
}

function shuffleQuestions(items) {
  var list = items.slice();
  for (var i = list.length - 1; i > 0; i -= 1) {
    var j = Math.floor(Math.random() * (i + 1));
    var swap = list[i]; list[i] = list[j]; list[j] = swap;
  }
  return list;
}

function startPrecisionPractice() {
  clearAutoNext();
  var module = getCurrentModule();
  if (!module) return;
  var all = module.questions || [];
  var level = Number(progress.masteryByModule[module.id]) || 1;
  var used = Array.isArray(progress.usedQuestionIds[module.id]) ? progress.usedQuestionIds[module.id].slice() : [];
  var fresh = all.filter(function(question) { return used.indexOf(question.id) === -1; });
  if (fresh.length < 5) {
    used = [];
    fresh = all.slice();
    lastAdaptiveNote = '本科学题库已轮换一轮，开始新一轮出题。';
  }
  var currentLevel = fresh.filter(function(question) { return Number(question.level) === level; });
  var nearLevel = fresh.filter(function(question) { return Math.abs(Number(question.level) - level) === 1; });
  var otherLevel = fresh.filter(function(question) { return Math.abs(Number(question.level) - level) > 1; });
  var bank = (progress.wrongBank || []).filter(function(item) { return item.moduleId === module.id; });
  var topicCounts = {};
  bank.forEach(function(item) { topicCounts[item.topic || ''] = (topicCounts[item.topic || ''] || 0) + 1; });
  var priorityTopics = Object.keys(topicCounts).sort(function(a, b) { return topicCounts[b] - topicCounts[a]; });
  function prioritize(list) {
    if (!priorityTopics.length) return shuffleQuestions(list);
    var preferred = list.filter(function(question) { return priorityTopics.indexOf(question.topic) !== -1; });
    var rest = list.filter(function(question) { return priorityTopics.indexOf(question.topic) === -1; });
    return shuffleQuestions(preferred).concat(shuffleQuestions(rest));
  }
  var candidates = prioritize(currentLevel).concat(prioritize(nearLevel), prioritize(otherLevel));
  var chosen = [];
  var topicSeen = {};
  candidates.forEach(function(question) {
    if (chosen.length >= 5) return;
    var topic = question.topic || '基础练习';
    if (!topicSeen[topic]) {
      topicSeen[topic] = true;
      chosen.push(question);
    }
  });
  candidates.forEach(function(question) {
    if (chosen.length < 5 && chosen.indexOf(question) === -1) chosen.push(question);
  });
  if (chosen.length < 5) {
    lastAdaptiveNote = '本学科题库需要补充更多题目；本轮先练完当前可用内容。';
  }
  if (!chosen.length) {
    if (el.precisionStatus) el.precisionStatus.textContent = '题库暂时没有可用题目，请更新 data/content.json。';
    return;
  }
  progress.usedQuestionIds[module.id] = used.concat(chosen.map(function(question) { return question.id; }));
  practiceSession = { moduleId: module.id, level: level, questions: chosen, correct: 0, correctIds: {}, completed: false };
  currentQuestionIndex = 0;
  saveProgress();
  renderApp();
  if (el.precisionStatus) el.precisionStatus.textContent = '本轮 5 题 · ' + ({1:'基础诊断',2:'巩固提升',3:'综合挑战'}[level]) + '。答题后会更新建议。';
  speak(module.name + '本轮五道题开始。慢慢读题，选好答案。', 'zh-CN');
}

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function formatTime(seconds) {
  var minute = Math.floor(seconds / 60);
  var second = seconds % 60;
  return String(minute).padStart(2, '0') + ':' + String(second).padStart(2, '0');
}

function startStudyTimer() {
  if (studyTimer) return;
  studyTimer = window.setInterval(function() {
    progress.studyTime += 1;
    updateParentStats();
    if (progress.studyTime % 10 === 0) saveProgress();
  }, 1000);
}

function initSpeech() {
  if (!('speechSynthesis' in window)) {
    // Recorded audio remains usable even without speech synthesis.
    if (el.voiceSelect) {
      el.voiceSelect.disabled = true;
      el.voiceSelect.innerHTML = '<option value="">此设备不支持系统朗读</option>';
    }
    return;
  }
  loadVoices();
  window.speechSynthesis.onvoiceschanged = loadVoices;
}

function localeKey(voice) {
  return String(voice && voice.lang || '').replace(/_/g, '-').toLowerCase();
}

function loadVoices() {
  if (!('speechSynthesis' in window)) return;
  voices = window.speechSynthesis.getVoices()
    .filter(function(voice) {
      var locale = localeKey(voice);
      return locale === 'zh-cn' || locale === 'en-us';
    })
    .sort(function(a, b) { return voiceScore(b) - voiceScore(a); });
  var preferred = voices.find(function(voice) { return localeKey(voice) === selectedVoiceLocale.toLowerCase(); });
  selectedVoice = preferred || voices.find(function(voice) { return localeKey(voice) === 'zh-cn'; }) || null;
  renderVoiceSelect();
}

function voiceScore(voice) {
  var name = String(voice && voice.name || '');
  var score = 0;
  if (/natural/i.test(name)) score += 8;
  if (/neural/i.test(name)) score += 7;
  if (/enhanced|premium/i.test(name)) score += 5;
  if (/online/i.test(name)) score += 3;
  if (/Microsoft/i.test(name)) score += 1;
  return score;
}

function bestVoiceFor(locale) {
  var wanted = String(locale || '').toLowerCase();
  return voices.find(function(voice) { return localeKey(voice) === wanted; }) || null;
}

function renderVoiceSelect() {
  if (!el.voiceSelect) return;
  el.voiceSelect.innerHTML = '';
  [
    { locale: 'zh-CN', label: '中文普通话' },
    { locale: 'en-US', label: '美式英语' }
  ].forEach(function(profile) {
    var voice = bestVoiceFor(profile.locale.toLowerCase());
    var option = document.createElement('option');
    option.value = profile.locale;
    option.textContent = voice
      ? profile.label + ' · ' + cleanVoiceName(voice.name)
      : profile.label + ' · 设备未提供';
    el.voiceSelect.appendChild(option);
  });
  el.voiceSelect.value = selectedVoiceLocale;
}

function cleanVoiceName(name) {
  return String(name || '系统语音')
    .replace(/^Microsoft\s+/i, '')
    .replace(/\s*[-(]\s*(Chinese.*|English.*|United States).*$/i, '')
    .replace(/\s+Online\s*\(Natural\)/i, '');
}

function pickVoice(lang) {
  var target = String(lang || 'zh-CN').toLowerCase().indexOf('en') === 0 ? 'en-us' : 'zh-cn';
  if (selectedVoice && localeKey(selectedVoice) === target) return selectedVoice;
  return bestVoiceFor(target);
}

// Recordings stay in this browser's IndexedDB. Static audio URLs can also be
// supplied as question.audio (relative to the site, e.g. ./assets/audio/id.mp3).
var activeRecording = null;
var playbackGeneration = 0;
function stopRecording() {
  playbackGeneration += 1;
  if (activeRecording) {
    activeRecording.pause();
    if (activeRecording.dataset.objectUrl) URL.revokeObjectURL(activeRecording.dataset.objectUrl);
    activeRecording = null;
  }
}
function openAudioDB() {
  return new Promise(function(resolve, reject) {
    if (!('indexedDB' in window)) { reject(new Error('设备不支持录音存储')); return; }
    var request = indexedDB.open('star-sprout-recordings', 1);
    request.onupgradeneeded = function() { request.result.createObjectStore('recordings'); };
    request.onsuccess = function() { resolve(request.result); };
    request.onerror = function() { reject(request.error); };
    request.onblocked = function() { reject(new Error('录音存储被占用')); };
  });
}
async function audioStore(action, key, value) {
  var db = await openAudioDB();
  return new Promise(function(resolve, reject) {
    var tx = db.transaction('recordings', action === 'get' ? 'readonly' : 'readwrite');
    var store = tx.objectStore('recordings');
    var req = action === 'get' ? store.get(key) : action === 'put' ? store.put(value, key) : store.delete(key);
    tx.oncomplete = function() { db.close(); resolve(req.result); };
    tx.onerror = tx.onabort = function() { db.close(); reject(tx.error || new Error('录音存储失败')); };
  });
}
function audioMessage(text) { if (el.audioStatus) el.audioStatus.textContent = text; }
function recordingKey(question) { return question && question.id ? question.id : ''; }
async function playQuestion(question) {
  if (!voiceEnabled || !question) return;
  stopRecording();
  var generation = playbackGeneration;
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  var source = staticVoiceAssets[question.id] || question.audio || '';
  if (source) {
    try {
      var url = new URL(source, document.baseURI);
      var base = new URL('./', document.baseURI);
      if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) source = '';
      else source = url.href;
    } catch (_) { source = ''; }
  }
  async function fallbackToLocalOrSystem() {
    if (activeRecording && !activeRecording.dataset.objectUrl) {
      activeRecording.pause();
      activeRecording = null;
    }
    if (generation !== playbackGeneration) return;
    var localBlob = null;
    try { if (recordingKey(question)) localBlob = await audioStore('get', recordingKey(question)); } catch (_) { /* system fallback */ }
    if (generation !== playbackGeneration) return;
    if (localBlob) {
      var objectUrl = URL.createObjectURL(localBlob);
      var localAudio = new Audio(objectUrl);
      activeRecording = localAudio;
      localAudio.dataset.objectUrl = objectUrl;
      localAudio.onended = function() { if (activeRecording === localAudio) stopRecording(); };
      try { await localAudio.play(); return; } catch (_) { stopRecording(); }
    }
    speak(question.tts || question.prompt, question.lang);
  }
  if (source) {
    var staticAudio = new Audio(source);
    var staticFallbackStarted = false;
    activeRecording = staticAudio;
    staticAudio.onended = function() { if (activeRecording === staticAudio) stopRecording(); };
    staticAudio.onerror = function() {
      if (!staticFallbackStarted) {
        staticFallbackStarted = true;
        fallbackToLocalOrSystem();
      }
    };
    try { await staticAudio.play(); return; } catch (_) {
      staticFallbackStarted = true;
      await fallbackToLocalOrSystem();
      return;
    }
  }
  await fallbackToLocalOrSystem();
}
async function saveQuestionAudio(file) {
  var question = getCurrentQuestion();
  var key = recordingKey(question);
  if (!file || !key) return;
  if (!file.type.startsWith('audio/') || file.size > 10 * 1024 * 1024) {
    audioMessage('请选择不超过 10 MB 的音频文件。'); return;
  }
  try { await audioStore('put', key, file); audioMessage('当前题目的录音已保存。'); }
  catch (_) { audioMessage('无法保存录音，请检查浏览器存储权限。'); }
}
async function removeQuestionAudio() {
  var key = recordingKey(getCurrentQuestion());
  if (!key) return;
  try { await audioStore('delete', key); audioMessage('已移除本机录音。'); }
  catch (_) { audioMessage('无法移除录音，请检查浏览器存储权限。'); }
}
function speak(text, lang) {
  stopRecording();
  if (!voiceEnabled || !text || !('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  var utterance = new SpeechSynthesisUtterance(text);
  var isEnglish = String(lang || '').toLowerCase().indexOf('en') === 0;
  utterance.lang = isEnglish ? 'en-US' : 'zh-CN';
  var config = appData && appData.ttsConfig ? appData.ttsConfig : {};
  utterance.rate = isEnglish ? (config.rateEn || 0.88) : (config.rateZh || 0.88);
  utterance.pitch = config.pitch || 1;
  var voice = pickVoice(utterance.lang);
  if (voice) utterance.voice = voice;
  window.speechSynthesis.speak(utterance);
}

function getModules() {
  return appData && Array.isArray(appData.modules) ? appData.modules : [];
}

function getCurrentModule() {
  var modules = getModules();
  return modules[currentModuleIndex] || modules[0] || null;
}

function getQuestions(module) {
  if (!module) return [];
  if (practiceSession && practiceSession.moduleId === module.id) return practiceSession.questions;
  return Array.isArray(module.questions) ? module.questions : [];
}

function getCurrentQuestion() {
  var module = getCurrentModule();
  var questions = getQuestions(module);
  return questions[currentQuestionIndex] || questions[0] || null;
}

function iconFor(module) {
  if (!module) return './assets/icon.svg';
  if (moduleIconMap[module.id]) return moduleIconMap[module.id];
  return module.icon ? './assets/' + module.icon : './assets/icon.svg';
}

function renderModules() {
  if (!el.moduleList) return;
  el.moduleList.innerHTML = '';
  getModules().forEach(function(module, index) {
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'module-btn' + (index === currentModuleIndex ? ' active' : '');
    button.setAttribute('aria-label', module.name);

    var img = document.createElement('img');
    img.src = iconFor(module);
    img.alt = module.name;

    var text = document.createElement('div');
    var title = document.createElement('strong');
    title.textContent = module.name;
    var sub = document.createElement('span');
    sub.textContent = (module.topics || []).slice(0, 2).join(' · ');
    text.appendChild(title);
    text.appendChild(sub);

    button.appendChild(img);
    button.appendChild(text);
    button.addEventListener('click', function() {
      clearAutoNext();
      practiceSession = null;
      currentModuleIndex = index;
      currentQuestionIndex = 0;
      renderApp();
      speak(module.name + '。' + module.description, 'zh-CN');
    });
    el.moduleList.appendChild(button);
  });
}

function renderModuleSummary() {
  var module = getCurrentModule();
  if (!module) return;
  if (el.moduleKicker) el.moduleKicker.textContent = module.kicker || module.name;
  if (el.moduleTitle) el.moduleTitle.textContent = module.name;
  if (el.moduleDesc) el.moduleDesc.textContent = module.description || '';
  if (!el.topicChips) return;
  el.topicChips.innerHTML = '';
  (module.topics || []).forEach(function(topic) {
    var chip = document.createElement('span');
    chip.className = 'topic-chip';
    chip.textContent = topic;
    el.topicChips.appendChild(chip);
  });
}

function renderQuestion() {
  stopRecording();
  var module = getCurrentModule();
  var questions = getQuestions(module);
  var question = getCurrentQuestion();
  if (!question) return;

  if (el.questionCard) {
    el.questionCard.classList.remove('correct', 'wrong');
  }
  if (el.questionCount) {
    el.questionCount.textContent = (currentQuestionIndex + 1) + ' / ' + questions.length;
  }
  if (el.visualEmoji) el.visualEmoji.textContent = question.visualEmoji || '🌟';
  if (el.visualText) el.visualText.textContent = question.visualText || question.topic || '';
  if (el.questionTitle) el.questionTitle.textContent = question.title || '';
  if (el.questionPrompt) el.questionPrompt.textContent = question.prompt || '';
  if (el.questionTopic) el.questionTopic.textContent = question.topic || '';
  if (el.feedback) {
    el.feedback.textContent = '';
    el.feedback.className = 'feedback';
  }

  renderOptions(question);
  var sessionCanReassess = practiceSession && !practiceSession.completed && module && practiceSession.moduleId === module.id;
  if (progress.answered[answerKey()] && !sessionCanReassess) showFeedback(true, '这题已经答对啦，积分已记下。');
}

function renderOptions(question) {
  if (!el.optionList) return;
  el.optionList.innerHTML = '';
  var module = getCurrentModule();
  var sessionCanReassess = practiceSession && !practiceSession.completed && module && practiceSession.moduleId === module.id;
  var alreadyCorrect = !!progress.answered[answerKey()] && !sessionCanReassess;
  (question.options || []).forEach(function(option) {
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'option-btn';
    button.textContent = option;
    if (alreadyCorrect) {
      button.disabled = true;
      if (option === question.answer) button.classList.add('correct');
    } else {
      button.addEventListener('click', function() {
        chooseAnswer(button, option, question);
      });
    }
    el.optionList.appendChild(button);
  });
}

function chooseAnswer(button, option, question) {
  clearAutoNext();
  var isCorrect = option === question.answer;
  var buttons = Array.prototype.slice.call(el.optionList.querySelectorAll('.option-btn'));
  buttons.forEach(function(btn) {
    btn.disabled = isCorrect;
    btn.classList.remove('correct', 'wrong');
    if (btn.textContent === question.answer && isCorrect) btn.classList.add('correct');
  });

  if (isCorrect) {
    button.classList.add('correct');
    showFeedback(true, question.success || '答对了！3秒后进入下一题。');
    markCorrect();
    if (practiceSession && practiceSession.moduleId === (getCurrentModule() && getCurrentModule().id) && !practiceSession.correctIds[question.id]) {
      practiceSession.correctIds[question.id] = true;
      practiceSession.correct += 1;
    }
    speak((question.success || '答对了。') + ' 三秒后进入下一题。', question.lang || 'zh-CN');
    autoNextTimer = window.setTimeout(function() {
      nextQuestion();
    }, 3000);
  } else {
    button.classList.add('wrong');
    showFeedback(false, question.hint || '再观察一下，重新选择。');
    progress.wrong += 1;
    addWrongQuestion(question, option);
    saveProgress();
    updateParentStats();
    speak(question.hint || '答错了，请再试一次。', question.lang || 'zh-CN');
  }
}

function showFeedback(correct, text) {
  if (el.questionCard) {
    el.questionCard.classList.remove('correct', 'wrong');
    el.questionCard.classList.add(correct ? 'correct' : 'wrong');
  }
  if (el.feedback) {
    el.feedback.textContent = text;
    el.feedback.className = 'feedback ' + (correct ? 'correct' : 'wrong');
  }
}

function answerKey() {
  var module = getCurrentModule();
  var question = getCurrentQuestion();
  return (module ? module.id : 'module') + '_' + (question && question.id ? question.id : currentQuestionIndex);
}

function markCorrect() {
  var key = answerKey();
  if (!progress.answered[key]) {
    progress.answered[key] = true;
    progress.correct += 1;
    progress.stars += 1;
    progress.dailyCorrect = (progress.dailyCorrect || 0) + 1;
  }
  progress.wrongBank = (progress.wrongBank || []).filter(function(item) { return item.key !== key; });
  saveProgress();
  updateParentStats();
}

function addWrongQuestion(question, selected) {
  var module = getCurrentModule();
  var key = answerKey();
  var record = {
    key: key,
    moduleId: module ? module.id : '',
    moduleName: module ? module.name : '',
    topic: question.topic || '基础练习',
    title: question.title || '',
    prompt: question.prompt || '',
    selected: selected,
    answer: question.answer || '',
    hint: question.hint || '',
    time: formatDateTime(new Date())
  };
  var list = Array.isArray(progress.wrongBank) ? progress.wrongBank : [];
  var existingIndex = list.findIndex(function(item) {
    return item.key === key;
  });
  if (existingIndex >= 0) {
    list.splice(existingIndex, 1, record);
  } else {
    list.push(record);
  }
  progress.wrongBank = list.slice(-50);
}

function clearAutoNext() {
  if (autoNextTimer) {
    window.clearTimeout(autoNextTimer);
    autoNextTimer = null;
  }
}

function finishAdaptiveSession() {
  if (!practiceSession || practiceSession.completed) return;
  var module = getCurrentModule();
  var score = practiceSession.correct;
  var oldLevel = practiceSession.level;
  var nextLevel = oldLevel;
  if (score >= 4 && oldLevel < 3) nextLevel += 1;
  else if (score <= 2 && oldLevel > 1) nextLevel -= 1;
  if (module) progress.masteryByModule[module.id] = nextLevel;
  practiceSession.completed = true;
  practiceSession.nextLevel = nextLevel;
  var advice = score >= 4 ? '掌握得不错，下一轮提高难度。' : (score <= 2 ? '先回到更基础的题，慢慢巩固。' : '保持当前难度，再练一轮看看。');
  lastAdaptiveNote = '本轮答对 ' + score + '/5 题。' + advice;
  saveProgress();
  renderModules();
  updatePrecisionPlan();
  showFeedback(true, lastAdaptiveNote + ' 点“下一题”开始新一轮。');
  speak(lastAdaptiveNote, 'zh-CN');
}

function nextQuestion() {
  clearAutoNext();
  var module = getCurrentModule();
  var questions = getQuestions(module);
  if (!questions.length) return;
  if (practiceSession && module && practiceSession.moduleId === module.id) {
    if (practiceSession.completed) {
      startPrecisionPractice();
      return;
    }
    if (currentQuestionIndex < questions.length - 1) {
      currentQuestionIndex += 1;
      renderQuestion();
      return;
    }
    finishAdaptiveSession();
    return;
  }
  var modules = getModules();
  if (currentQuestionIndex < questions.length - 1) {
    currentQuestionIndex += 1;
    renderQuestion();
    return;
  }
  if (currentModuleIndex < modules.length - 1) {
    currentModuleIndex += 1;
    currentQuestionIndex = 0;
    renderApp();
    var nextModule = getCurrentModule();
    if (nextModule) speak('进入' + nextModule.name + '，继续后续学习。', 'zh-CN');
    return;
  }
  showFeedback(true, '全部内容已经学完，可以回到任意板块继续复习。');
}

function prevQuestion() {
  clearAutoNext();
  var module = getCurrentModule();
  var questions = getQuestions(module);
  if (!questions.length) return;
  currentQuestionIndex = (currentQuestionIndex - 1 + questions.length) % questions.length;
  renderQuestion();
}

function renderApp() {
  renderModules();
  renderModuleSummary();
  renderQuestion();
  renderRewards();
  updateParentStats();
}

async function loadContent() {
  try {
    var response = await fetch('./data/content.json', { cache: 'no-store' });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    appData = await response.json();
    try {
      var audioResponse = await fetch('./data/voice-assets.json', { cache: 'no-store' });
      if (audioResponse.ok) {
        var audioData = await audioResponse.json();
        staticVoiceAssets = audioData && audioData.audio && typeof audioData.audio === 'object' ? audioData.audio : {};
      } else staticVoiceAssets = {};
    } catch (_) { staticVoiceAssets = {}; }
    (appData.modules || []).forEach(function(module) {
      (module.questions || []).forEach(function(question, index) {
        if (!question.id) question.id = module.id + '-' + String(index + 1).padStart(3, '0');
        question.level = Math.max(1, Math.min(3, Number(question.level) || 1));
      });
    });
    if (el.bankUpdateLine) {
      var info = appData.bankInfo || {};
      el.bankUpdateLine.textContent = '题库版本 ' + (info.version || appData.version || '本地') + ' · 在线优先更新，离线使用缓存';
      el.bankUpdateLine.title = info.contentPolicy || '题库内容由项目数据源提供';
    }
    renderApp();
  } catch (error) {
    console.error('内容加载失败：', error);
    if (el.feedback) {
      el.feedback.textContent = '内容加载失败，请检查 data/content.json。';
      el.feedback.className = 'feedback wrong';
    }
  }
}

function bindEvents() {
  initIntroCard();

  if (el.audioFile) el.audioFile.addEventListener('change', function() { saveQuestionAudio(el.audioFile.files[0]); el.audioFile.value = ''; });
  if (el.removeAudio) el.removeAudio.addEventListener('click', removeQuestionAudio);
  if (el.voiceSelect) {
    el.voiceSelect.addEventListener('change', function() {
      selectedVoiceLocale = el.voiceSelect.value || 'zh-CN';
      selectedVoice = bestVoiceFor(selectedVoiceLocale.toLowerCase());
    });
  }
  if (el.voicePreviewBtn) {
    el.voicePreviewBtn.addEventListener('click', function() {
      if (selectedVoiceLocale === 'en-US') {
        speak('Hello! Let\'s read together. Take your time and enjoy learning.', 'en-US');
      } else {
        speak('你好，我们一起读一读。慢慢来，想清楚再回答。', 'zh-CN');
      }
    });
  }

  if (el.voiceToggle) {
    el.voiceToggle.addEventListener('click', function() {
      voiceEnabled = !voiceEnabled;
      if (!voiceEnabled) { stopRecording(); if ('speechSynthesis' in window) window.speechSynthesis.cancel(); }
      el.voiceToggle.classList.toggle('active', voiceEnabled);
      if (el.voiceToggleIcon) el.voiceToggleIcon.classList.toggle('is-muted', !voiceEnabled);
      el.voiceToggle.setAttribute('aria-pressed', String(voiceEnabled));
      el.voiceToggle.setAttribute('aria-label', voiceEnabled ? '关闭语音' : '开启语音');
      el.voiceToggle.setAttribute('title', voiceEnabled ? '关闭语音' : '开启语音');
      if (el.voiceToggleText) el.voiceToggleText.textContent = voiceEnabled ? '语音开' : '语音关';
    });
  }

  if (el.speakModuleBtn) {
    el.speakModuleBtn.addEventListener('click', function() {
      var module = getCurrentModule();
      if (module) speak(module.name + '。' + module.description, 'zh-CN');
    });
  }

  if (el.speakQuestionBtn) {
    el.speakQuestionBtn.addEventListener('click', function() {
      var question = getCurrentQuestion();
      if (!question) return;
      el.speakQuestionBtn.classList.add('speaking');
      playQuestion(question);
      window.setTimeout(function() {
        el.speakQuestionBtn.classList.remove('speaking');
      }, 1200);
    });
  }

  if (el.prevQuestionBtn) el.prevQuestionBtn.addEventListener('click', prevQuestion);
  if (el.nextQuestionBtn) el.nextQuestionBtn.addEventListener('click', nextQuestion);

  if (el.achievementToggle) el.achievementToggle.addEventListener('click', openParentModal);
  if (el.parentClose) el.parentClose.addEventListener('click', closeParentModal);
  if (el.parentBackdrop) el.parentBackdrop.addEventListener('click', closeParentModal);
  if (el.aiPracticeBtn) el.aiPracticeBtn.addEventListener('click', startPrecisionPractice);
  document.addEventListener('keydown', function(event) {
    if (event.key === 'Escape') closeParentModal();
  });

  if (el.customExchangeBtn) {
    el.customExchangeBtn.addEventListener('click', redeemCustomReward);
  }
}

function initIntroCard() {
  var hasSeen = localStorage.getItem(INTRO_SEEN_KEY) === '1';
  if (hasSeen && el.introCard) {
    el.introCard.classList.add('dismissed');
  }
  if (el.introDismiss) {
    el.introDismiss.addEventListener('click', function() {
      localStorage.setItem(INTRO_SEEN_KEY, '1');
      if (el.introCard) el.introCard.classList.add('dismissed');
    });
  }
}

function openParentModal() {
  updateParentStats();
  if (el.parentModal) el.parentModal.hidden = false;
}

function closeParentModal() {
  if (el.parentModal) el.parentModal.hidden = true;
}

function redeemReward(button) {
  var reward = button.getAttribute('data-reward') || '积分奖励';
  var cost = getRewardCost(button, reward);
  if (!cost) return;
  completeRewardExchange(reward, cost);
}

function redeemCustomReward() {
  var reward = el.customReward ? el.customReward.value.trim() : '';
  var cost = el.customCost ? Number(el.customCost.value) : 0;
  if (!reward) {
    if (el.exchangeMessage) {
      el.exchangeMessage.textContent = '请先输入想兑换的项目名称。';
      el.exchangeMessage.className = 'exchange-message warn';
    }
    return;
  }
  if (!Number.isInteger(cost) || cost <= 0) {
    if (el.exchangeMessage) {
      el.exchangeMessage.textContent = '请输入大于 0 的积分数。';
      el.exchangeMessage.className = 'exchange-message warn';
    }
    return;
  }
  var exchanged = completeRewardExchange(reward, cost);
  if (exchanged) {
    if (el.customReward) el.customReward.value = '';
    if (el.customCost) el.customCost.value = '';
  }
}

function getRewardCost(button, reward) {
  var presetCost = Number(button.getAttribute('data-cost') || 0);
  if (Number.isInteger(presetCost) && presetCost > 0) return presetCost;
  var input = window.prompt('请输入兑换「' + reward + '」要消耗的积分：', '1');
  if (input === null) return 0;
  var cost = Number(input);
  if (!Number.isInteger(cost) || cost <= 0) {
    if (el.exchangeMessage) {
      el.exchangeMessage.textContent = '请输入大于 0 的整数积分。';
      el.exchangeMessage.className = 'exchange-message warn';
    }
    return 0;
  }
  return cost;
}

function completeRewardExchange(reward, cost) {
  if (progress.stars < cost) {
    if (el.exchangeMessage) {
      el.exchangeMessage.textContent = '积分还不够，继续学习再来兑换吧。';
      el.exchangeMessage.className = 'exchange-message warn';
    }
    speak('积分还不够，继续学习再来兑换吧。', 'zh-CN');
    return false;
  }

  progress.stars -= cost;
  progress.exchangeLog.push({
    reward: reward,
    cost: cost,
    time: formatDateTime(new Date())
  });
  saveProgress();
  updateParentStats();
  if (el.exchangeMessage) {
    el.exchangeMessage.textContent = '兑换成功：' + reward + '。';
    el.exchangeMessage.className = 'exchange-message success';
  }
  speak('兑换成功，' + reward + '。', 'zh-CN');
  return true;
}

function formatDateTime(date) {
  var month = String(date.getMonth() + 1).padStart(2, '0');
  var day = String(date.getDate()).padStart(2, '0');
  var hour = String(date.getHours()).padStart(2, '0');
  var minute = String(date.getMinutes()).padStart(2, '0');
  return month + '-' + day + ' ' + hour + ':' + minute;
}

function initPWA() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(function(error) {
      console.warn('Service Worker 注册失败：', error);
    });
  }

  var standalone = !!navigator.standalone || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  if (el.installBtn && !standalone) el.installBtn.hidden = false;

  window.addEventListener('beforeinstallprompt', function(event) {
    event.preventDefault();
    deferredInstallPrompt = event;
    if (el.installBtn) el.installBtn.hidden = false;
  });

  window.addEventListener('appinstalled', function() {
    deferredInstallPrompt = null;
    if (el.installBtn) el.installBtn.hidden = true;
    if (el.installHint) el.installHint.hidden = true;
  });

  if (el.installBtn) {
    el.installBtn.addEventListener('click', async function() {
      if (deferredInstallPrompt) {
        var promptEvent = deferredInstallPrompt;
        deferredInstallPrompt = null;
        await promptEvent.prompt();
        try { await promptEvent.userChoice; } catch (_) { /* browser dismissed the prompt */ }
        return;
      }
      if (!el.installHint) return;
      var isAppleMobile = /iPhone|iPad|iPod/i.test(navigator.userAgent || '') ||
        (navigator.platform === 'MacIntel' && Number(navigator.maxTouchPoints) > 1);
      el.installHint.textContent = isAppleMobile
        ? '在 Safari 中点“分享”，再选择“添加到主屏幕”。'
        : '打开浏览器菜单，选择“安装应用”或“添加到主屏幕”。';
      el.installHint.hidden = false;
    });
  }
}

function init() {
  bindElements();
  readProgress();
  var now = new Date();
  var todayKey = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
  if (progress.dailyDate !== todayKey) {
    progress.dailyDate = todayKey;
    progress.dailyCorrect = 0;
    saveProgress();
  }
  updateParentStats();
  bindEvents();
  initSpeech();
  initPWA();
  startStudyTimer();
  loadContent();
}

document.addEventListener('visibilitychange', function() {
  if (document.hidden) {
    saveProgress();
    if (studyTimer) {
      window.clearInterval(studyTimer);
      studyTimer = null;
    }
  } else {
    startStudyTimer();
  }
});

window.addEventListener('beforeunload', function() {
  clearAutoNext();
  saveProgress();
});

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
