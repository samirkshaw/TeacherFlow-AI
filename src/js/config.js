const API_BASE = (function resolveApiBase() {
    if (typeof window !== 'undefined') {
        if (window.TEACHERFLOW_API_BASE) {
            return window.TEACHERFLOW_API_BASE;
        }
        const host = window.location.hostname;
        if (host === 'localhost' || host === '127.0.0.1' || window.location.protocol === 'file:') {
            return 'http://localhost:3001';
        }
    }
    return 'https://hq-dopamine-ps-04-undt.vercel.app';
})();
