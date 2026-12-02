/*
 * 2.0-C 게스트 웹 - 받기 함수(fn_guest_receive) 하나만 부른다(publishable 키 · 표 직접 접근 0 · service_role 0 · 절대 규칙 7).
 * 토큰은 주소의 # 뒤에서 읽어 함수로만 보낸다 - 화면 · 콘솔 · 오류 문장에 찍지 않는다.
 * 설정은 같은 폴더 config.js 한 개(window.ONDOLOG_GUEST = { supabaseUrl, publishableKey }) - 저장소에는 빈 견본(config.sample.js)만.
 * 결과 상태: open(W01) · sent(W02) · closed(W03) · full(W04) · invalid(토큰 모양 · 서버 invalid · 첫 보기 400) ·
 *   error(부르지 못함 = 설정 문법 · 모양 오류 · 네트워크 · HTTP 오류 - 원인은 화면 · 콘솔에 0). 닉네임 20자 · 질문마다 100자(서버도 같은 CHECK).
 */
(function () {
  'use strict'
  var LIMIT_NICK = 20
  var LIMIT_ANSWER = 100
  var cfg = window.ONDOLOG_GUEST || {}
  var $ = function (id) { return document.getElementById(id) }
  var len = function (s) { return Array.from(s || '').length }
  var token = (location.hash || '').replace(/^#/, '')
  var refs = []

  function show(id) {
    ;['loading', 'form', 'sent', 'closed', 'full', 'invalid', 'error'].forEach(function (x) { $(x).hidden = x !== id })
  }
  function md(date) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date || '')
    return m ? Number(m[2]) + '월 ' + Number(m[3]) + '일' : ''
  }
  /** 받침이 있으면 "과", 없으면 "와"(한글이 아니면 "와"). */
  function withParticle(name) {
    var c = name.charCodeAt(name.length - 1) - 0xac00
    return c >= 0 && c < 11172 && c % 28 !== 0 ? '과' : '와'
  }
  function names(list) {
    return (list || []).filter(function (x) { return typeof x === 'string' && x }).join(' · ')
  }

  function call(submission) {
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(cfg.supabaseUrl || '') || !cfg.publishableKey) {
      return Promise.reject(new Error('config'))
    }
    return fetch(cfg.supabaseUrl + '/rest/v1/rpc/fn_guest_receive', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: cfg.publishableKey },
      body: JSON.stringify({ p_token: token, p_submission: submission || null }),
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    }).then(function (res) {
      // 400(22023) - 보내기 중이면 글자 수 거부(다시 쓸 수 있음) · 첫 보기면 쓸 수 없는 토큰(빈 양식 0)
      if (res.status === 400) return submission ? { state: 'bad' } : { state: 'invalid' }
      if (!res.ok) throw new Error('http')
      return res.json()
    })
  }

  function render(r) {
    if (!r || r.state === 'invalid') return show('invalid')
    if (r.state === 'closed') { $('closedOn').textContent = r.closesOn ? md(r.closesOn) + '까지 열려 있었어요.' : ''; return show('closed') }
    if (r.state === 'full') return show('full')
    if (r.state !== 'sent' && r.state !== 'open') return show('error')
    if (r.state === 'sent') {
      $('sentNames').textContent = names(r.names)
      $('sentMonth').textContent = r.issueMonth ? '고른 글은 ' + r.issueMonth + '월호 잡지에 실려요.' : ''
      return show('sent')
    }
    // open
    var who = names(r.names)
    $('names').textContent = who
    var ns = (r.names || []).filter(Boolean)
    $('title').textContent = (ns.length === 2 ? ns[0] + withParticle(ns[0]) + ' ' + ns[1] : ns.join('')) + '의 ' + (r.milestoneLabel || '') + '에 한마디 남겨 주세요'
    var box = $('questions')
    box.textContent = ''
    refs = []
    ;(r.questions || []).forEach(function (q, i) {
      refs.push(q.ref)
      var label = document.createElement('label')
      label.htmlFor = 'a-' + q.ref
      label.textContent = ['①', '②', '③'][i] + ' ' + q.text
      var field = document.createElement('div')
      field.className = 'field'
      var ta = document.createElement('textarea')
      ta.id = 'a-' + q.ref
      ta.maxLength = LIMIT_ANSWER
      ta.rows = 3
      ta.placeholder = '비워 둬도 괜찮아요'
      var count = document.createElement('span')
      count.className = 'count'
      count.dataset.for = ta.id
      count.textContent = '0 / ' + LIMIT_ANSWER
      field.appendChild(ta)
      field.appendChild(count)
      box.appendChild(label)
      box.appendChild(field)
    })
    show('form')
  }

  function counter(el) {
    var max = el.id === 'nickname' ? LIMIT_NICK : LIMIT_ANSWER
    var c = document.querySelector('.count[data-for="' + el.id + '"]')
    if (c) c.textContent = len(el.value) + ' / ' + max
  }
  document.addEventListener('input', function (e) { if (e.target && e.target.id) counter(e.target) })

  function fail(msg) {
    $('sendError').textContent = msg
    $('sendError').hidden = false
  }

  $('form').addEventListener('submit', function (e) {
    e.preventDefault()
    $('sendError').hidden = true
    var nick = $('nickname').value
    var answers = {}
    var any = false
    refs.forEach(function (ref) {
      var v = $('a-' + ref).value
      if (v.trim()) { answers[ref] = v; any = true }
      if (len(v) > LIMIT_ANSWER) any = false
    })
    if (!nick.trim() || len(nick) > LIMIT_NICK) return fail('닉네임을 20자 안으로 적어 주세요.')
    if (!any) return fail('질문 하나에는 답을 남겨 주세요. 질문마다 100자까지예요.')
    $('send').disabled = true
    call({ nickname: nick, answers: answers }).then(function (r) {
      if (r.state === 'bad') { $('send').disabled = false; return fail('글을 보내지 못했어요. 글자 수를 확인해 주세요.') }
      render(r)
    }).catch(function () {
      $('send').disabled = false
      fail('보내지 못했어요. 잠시 뒤 다시 시도해 주세요.')
    })
  })

  if (!/^[0-9a-f]{64}$/.test(token)) {
    show('invalid')
  } else {
    call(null).then(render).catch(function () { show('error') })
  }
})()
