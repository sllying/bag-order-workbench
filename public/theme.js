;(function () {
  var KEY = 'color-scheme'
  var meta = document.querySelector('meta[name="color-scheme"]')
  var mql = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null

  function readStored() {
    try {
      var val = localStorage.getItem(KEY)
      return val === 'light' || val === 'dark' ? val : null
    } catch {
      return null
    }
  }

  function apply(value) {
    var content = value === 'light' || value === 'dark' ? value : 'light dark'
    if (meta) meta.setAttribute('content', content)
    var resolved = content === 'light dark' ? (mql && mql.matches ? 'dark' : 'light') : content
    document.documentElement.dataset.resolvedTheme = resolved
    return content
  }

  apply(readStored())

  window.addEventListener('storage', function (e) {
    if (e.key === KEY) apply(readStored())
  })

  if (mql && mql.addEventListener) {
    mql.addEventListener('change', function () {
      if (!readStored()) apply(null)
    })
  }

  window.__xudanTheme = {
    get: function () {
      return readStored() || 'system'
    },
    resolved: function () {
      var s = readStored()
      if (s) return s
      return mql && mql.matches ? 'dark' : 'light'
    },
    set: function (mode) {
      var next = mode === 'light' || mode === 'dark' ? mode : null
      try {
        if (next) localStorage.setItem(KEY, next)
        else localStorage.removeItem(KEY)
      } catch {}
      apply(next)
    },
    toggle: function () {
      var current = this.resolved()
      var target = current === 'dark' ? 'light' : 'dark'
      var sys = mql && mql.matches ? 'dark' : 'light'
      this.set(target === sys ? 'system' : target)
      return this.resolved()
    },
  }
})()
