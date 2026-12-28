/**
 * 启蒙星球
 * 学科化任务结构 + Edge/Microsoft TTS + 答题反馈
 */
'use strict';

var appData = null;
var currentModuleIndex = 0;
var currentQuestionIndex = 0;
var selectedVoice = null;
var voices = [];
var voiceEnabled = true;
var autoNextTimer = null;
var studyTimer = null;
var deferredInstallPrompt = null;

var STORAGE_KEY = 'star_sprout_grade1_progress_v1';
var LEGACY_STORAGE_KEY = 'qimeng_planet_subject_progress_v1';
var INTRO_SEEN_KEY = 'qimeng_planet_intro_seen_v1';
var progress = {
  stars: 0,
  correct: 0,
  wrong: 0,
  studyTime: 0,
  dailyDate: '',
  dailyCorrect: 0,
  answered: {},
  exchangeLog: [],
  wrongBank: []
};

var moduleIconMap = {
  chinese: './assets/icon-chinese.jpg',
  math: './assets/icon-math.jpg',
  science: './assets/icon-science.jpg'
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
  el.voiceToggle = $('voice-toggle');
  el.voiceToggleIcon = $('voice-toggle-icon');
  el.voiceToggleText = $('voice-toggle-text');
  el.achievementToggle = $('achievement-toggle');
  el.parentModal = $('parent-modal');
  el.parentBackdrop = $('parent-backdrop');
  el.parentClose = $('parent-close');
  el.parentView = $('parent-view');
  el.installBtn = $('install-btn');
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
      raw = localStorage.getItem(LEGACY_STORAGE_KEY);
      migrated = !!raw;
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
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'exchange-item';
    button.setAttribute('data-reward', reward.name);
    button.setAttribute('data-cost', String(reward.cost));
    var art = document.createElement('span');
    art.className = 'reward-art reward-' + (reward.kind || 'gift');
    art.setAttribute('aria-hidden', 'true');
    art.textContent = reward.icon || '🎁';
    var name = document.createElement('strong');
    name.textContent = reward.name;
    var cost = document.createElement('span');
    cost.className = 'reward-cost';
    cost.textContent = reward.cost + ' 积分';
    var note = document.createElement('small');
    note.textContent = reward.note || '由家长确认';
    button.appendChild(art);
    button.appendChild(name);
    button.appendChild(cost);
    button.appendChild(note);
    button.addEventListener('click', function() { redeemReward(button); });
    el.exchangeList.appendChild(button);
  });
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
  var bank = Array.isArray(progress.wrongBank) ? progress.wrongBank : [];
  if (!bank.length) {
    el.precisionSummary.textContent = '目前还没有需要再练的题。先完成几道练习，系统会按学科和知识点整理建议。';
    var mastered = document.createElement('span');
    mastered.className = 'precision-tag';
    mastered.textContent = '错题清零';
    el.precisionTags.appendChild(mastered);
    if (el.aiPracticeBtn) el.aiPracticeBtn.textContent = '继续自由练习';
    return;
  }
  var counts = {};
  bank.forEach(function(item) {
    var key = (item.moduleId || '') + '|' + (item.topic || item.moduleName || '基础练习');
    counts[key] = (counts[key] || 0) + 1;
  });
  var target = Object.keys(counts).sort(function(a, b) { return counts[b] - counts[a]; })[0];
  var parts = target.split('|');
  var targetModule = getModules().find(function(module) { return module.id === parts[0]; });
  var topic = parts[1];
  el.precisionSummary.textContent = '根据错题记录，建议先巩固「' + (targetModule ? targetModule.name : '学习') + ' · ' + topic + '」。从相同知识点挑一题重新练习。';
  [targetModule ? targetModule.name : '重点回看', topic, counts[target] + ' 道待巩固'].forEach(function(label) {
    var tag = document.createElement('span');
    tag.className = 'precision-tag';
    tag.textContent = label;
    el.precisionTags.appendChild(tag);
  });
  if (el.aiPracticeBtn) el.aiPracticeBtn.textContent = '开始巩固 ' + topic;
}

function startPrecisionPractice() {
  var modules = getModules();
  var bank = Array.isArray(progress.wrongBank) ? progress.wrongBank : [];
  if (bank.length) {
    var counts = {};
    bank.forEach(function(item) {
      var key = item.moduleId + '|' + (item.topic || '基础练习');
      counts[key] = (counts[key] || 0) + 1;
    });
    var target = Object.keys(counts).sort(function(a, b) { return counts[b] - counts[a]; })[0].split('|');
    var moduleIndex = modules.findIndex(function(module) { return module.id === target[0]; });
    if (moduleIndex >= 0) {
      currentModuleIndex = moduleIndex;
      var questions = getQuestions(modules[moduleIndex]);
      var index = questions.findIndex(function(question) { return question.topic === target[1]; });
      currentQuestionIndex = index >= 0 ? index : 0;
      renderApp();
      speak('我们来练一练' + target[1] + '。先看题目，再慢慢想。', 'zh-CN');
      return;
    }
  }
  for (var m = 0; m < modules.length; m += 1) {
    var qs = getQuestions(modules[m]);
    for (var q = 0; q < qs.length; q += 1) {
      currentModuleIndex = m;
      currentQuestionIndex = q;
      if (!progress.answered[answerKey()]) {
        renderApp();
        speak('来做一道新的' + modules[m].name + '练习吧。', 'zh-CN');
        return;
      }
    }
  }
  currentModuleIndex = 0;
  currentQuestionIndex = 0;
  renderApp();
  speak('所有题目都答对啦，可以继续复习。', 'zh-CN');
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
    voiceEnabled = false;
    if (el.voiceToggle) el.voiceToggle.disabled = true;
    if (el.voiceSelect) el.voiceSelect.disabled = true;
    return;
  }
  loadVoices();
  window.speechSynthesis.onvoiceschanged = loadVoices;
}

function loadVoices() {
  if (!('speechSynthesis' in window)) return;
  voices = window.speechSynthesis.getVoices()
    .filter(function(voice) {
      var lang = String(voice.lang || '').toLowerCase();
      return lang.indexOf('zh') === 0 || lang.indexOf('en') === 0;
    })
    .sort(function(a, b) {
      return voiceScore(b) - voiceScore(a);
    });
  renderVoiceSelect();
}

function voiceScore(voice) {
  var name = String(voice.name || '');
  var score = 0;
  if (/Microsoft/i.test(name)) score += 4;
  if (/Neural|Xiaoxiao|Yunxi|Jenny|Huihui|Yaoyao|Kangkang/i.test(name)) score += 3;
  if (String(voice.lang || '').toLowerCase().indexOf('zh') === 0) score += 1;
  return score;
}

function renderVoiceSelect() {
  if (!el.voiceSelect) return;
  el.voiceSelect.innerHTML = '';
  if (!voices.length) {
    var empty = document.createElement('option');
    empty.value = '';
    empty.textContent = '系统语音';
    el.voiceSelect.appendChild(empty);
    return;
  }
  voices.forEach(function(voice, index) {
    var option = document.createElement('option');
    option.value = String(index);
    option.textContent = cleanVoiceName(voice.name);
    el.voiceSelect.appendChild(option);
  });
  selectedVoice = voices[0];
  el.voiceSelect.value = '0';
}

function cleanVoiceName(name) {
  return String(name || '语音')
    .replace('Microsoft ', '')
    .replace(' - Chinese (Simplified, PRC)', '')
    .replace(' - English (United States)', '');
}

function pickVoice(lang) {
  if (!voices.length) return null;
  var prefix = String(lang || 'zh-CN').toLowerCase().indexOf('en') === 0 ? 'en' : 'zh';
  if (selectedVoice && String(selectedVoice.lang || '').toLowerCase().indexOf(prefix) === 0) {
    return selectedVoice;
  }
  return voices.find(function(voice) {
    return String(voice.lang || '').toLowerCase().indexOf(prefix) === 0 && /Microsoft|Neural|Jenny|Xiaoxiao/i.test(String(voice.name || ''));
  }) || voices.find(function(voice) {
    return String(voice.lang || '').toLowerCase().indexOf(prefix) === 0;
  }) || voices[0];
}

function speak(text, lang) {
  if (!voiceEnabled || !text || !('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  var utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = lang || 'zh-CN';
  utterance.rate = appData && appData.ttsConfig ? appData.ttsConfig.rate || 0.9 : 0.9;
  utterance.pitch = appData && appData.ttsConfig ? appData.ttsConfig.pitch || 1 : 1;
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
  return module && Array.isArray(module.questions) ? module.questions : [];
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
  if (progress.answered[answerKey()]) showFeedback(true, '这题已经答对啦，积分已记下。');
}

function renderOptions(question) {
  if (!el.optionList) return;
  el.optionList.innerHTML = '';
  var alreadyCorrect = !!progress.answered[answerKey()];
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
  return (module ? module.id : 'module') + '_' + currentQuestionIndex;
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

function nextQuestion() {
  clearAutoNext();
  var modules = getModules();
  var module = getCurrentModule();
  var questions = getQuestions(module);
  if (!questions.length) return;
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

  if (el.voiceSelect) {
    el.voiceSelect.addEventListener('change', function() {
      var index = Number(el.voiceSelect.value);
      if (!Number.isNaN(index) && voices[index]) selectedVoice = voices[index];
    });
  }

  if (el.voiceToggle) {
    el.voiceToggle.addEventListener('click', function() {
      voiceEnabled = !voiceEnabled;
      if (!voiceEnabled && 'speechSynthesis' in window) window.speechSynthesis.cancel();
      el.voiceToggle.classList.toggle('active', voiceEnabled);
      if (el.voiceToggleIcon) el.voiceToggleIcon.textContent = voiceEnabled ? '🔊' : '🔇';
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
      speak(question.tts || question.prompt, question.lang || 'zh-CN');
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

  Array.prototype.slice.call(document.querySelectorAll('.exchange-item')).forEach(function(button) {
    button.addEventListener('click', function() {
      redeemReward(button);
    });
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

  window.addEventListener('beforeinstallprompt', function(event) {
    event.preventDefault();
    deferredInstallPrompt = event;
    if (el.installBtn) el.installBtn.hidden = false;
  });

  if (el.installBtn) {
    el.installBtn.addEventListener('click', function() {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      deferredInstallPrompt.userChoice.finally(function() {
        deferredInstallPrompt = null;
        el.installBtn.hidden = true;
      });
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
