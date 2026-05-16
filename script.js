// W3.5 Activity 9: Error Handling and Retry Logic Implementation

// Learning Objectives: Build resilient applications with intelligent error recovery
// Your Tasks: Complete 5 TODOs to master error handling patterns

class ErrorHandler {
    constructor() {
        this.stats = {
            totalRequests: 0,
            successfulRequests: 0,
            failedRequests: 0,
            totalRetries: 0,
            responseTimes: []
        };

        // TODO 3: populate circuitBreakerState with the fields the rest of this
        // class reads: isOpen, failureCount, lastFailureTime, threshold, timeout.
        // Verify: incrementCircuitBreakerFailures and isCircuitBreakerOpen run
        // without throwing on a fresh instance.
        this.circuitBreakerState = {
            isOpen: false,
            failureCount: 0,
            lastFailureTime: null,
            threshold: 3,
            timeout: 30000
        };

        this.currentRequest = {
            status: 'ready',
            attempt: 0,
            maxAttempts: 0,
            nextRetryTime: null
        };

        this.logEntries = [];
        this.initializeSettings();
    }

    initializeSettings() {
        this.maxRetries = 3;
        this.baseDelay = 1000;
        this.backoffType = 'exponential';
        this.requestTimeout = 5000;

        this.updateStats();
        this.updateCurrentRequest();
    }

    // Error Scenario Simulators (Pre-built for testing)

    async testNetworkTimeout() {
        this.log('Testing network timeout scenario...', 'info');
        try { await this.makeRequestWithRetry('timeout', 'Network Timeout Test'); } catch(e) {}
    }

    async testServerError() {
        this.log('Testing server error (500) scenario...', 'info');
        try { await this.makeRequestWithRetry('server-error', 'Server Error Test'); } catch(e) {}
    }

    async testRateLimiting() {
        this.log('Testing rate limiting (429) scenario...', 'info');
        try { await this.makeRequestWithRetry('rate-limit', 'Rate Limiting Test'); } catch(e) {}
    }

    async testUnauthorized() {
        this.log('Testing unauthorized (401) scenario...', 'info');
        try { await this.makeRequestWithRetry('unauthorized', 'Unauthorized Test'); } catch(e) {}
    }

    async testNotFound() {
        this.log('Testing not found (404) scenario...', 'info');
        try { await this.makeRequestWithRetry('not-found', 'Not Found Test'); } catch(e) {}
    }

    async testBadRequest() {
        this.log('Testing bad request (400) scenario...', 'info');
        try { await this.makeRequestWithRetry('bad-request', 'Bad Request Test'); } catch(e) {}
    }

    // TODO 1: write the retry loop. On each attempt, call simulateAPIRequest;
    // on success, reset the circuit breaker and return. On failure, check
    // isRetryableError — if retryable and attempts remain, wait calculateBackoffDelay
    // milliseconds and try again; else rethrow. Increment stats.totalRetries each retry.
    // Verify: server-error retries 3 times with 1s → 2s → 4s spacing; unauthorized fails immediately.
    async makeRequestWithRetry(errorType, requestName) {
        this.updateSettings();
        this.stats.totalRequests++;

        const startTime = Date.now();
        let attempt = 0;

        this.currentRequest = {
            status: 'loading',
            attempt: 0,
            maxAttempts: this.maxRetries + 1,
            nextRetryTime: null
        };

        if (this.isCircuitBreakerOpen()) {
            this.stats.failedRequests++;
            this.updateStats();
            
            this.currentRequest.status = 'error';
            this.updateCurrentRequest();
            
            const error = new Error('Circuit breaker is OPEN. Request blocked.');
            this.log(`❌ Blocked: ${requestName} - ${error.message}`, 'error');
            throw error;
        }

        while (attempt <= this.maxRetries) {
            this.currentRequest.attempt = attempt + 1;
            this.updateCurrentRequest();

            try {
                const response = await ErrorUtils.withTimeout(
                    this.simulateAPIRequest(errorType, attempt),
                    this.requestTimeout
                );
                this.resetCircuitBreaker();
                
                this.stats.successfulRequests++;
                this.stats.responseTimes.push(Date.now() - startTime);
                this.updateStats();
                
                this.currentRequest.status = 'success';
                this.currentRequest.nextRetryTime = null;
                this.updateCurrentRequest();
                
                this.log(`✅ Success: ${requestName} (Attempt ${attempt + 1})`, 'success');
                return response;
            } catch (error) {
                if (attempt < this.maxRetries && this.isRetryableError(error)) {
                    this.stats.totalRetries++;
                    this.updateStats();
                    
                    const delayMs = this.calculateBackoffDelay(attempt);
                    this.log(`⚠️ ${error.message} - Retrying in ${delayMs}ms (Attempt ${attempt + 1}/${this.maxRetries + 1})`, 'warning');
                    
                    this.currentRequest.status = 'retrying';
                    this.currentRequest.nextRetryTime = Date.now() + delayMs;
                    this.updateCurrentRequest();
                    
                    await this.delay(delayMs);
                    attempt++;
                } else {
                    this.incrementCircuitBreakerFailures();
                    
                    this.stats.failedRequests++;
                    this.stats.responseTimes.push(Date.now() - startTime);
                    this.updateStats();
                    
                    this.currentRequest.status = 'error';
                    this.currentRequest.nextRetryTime = null;
                    this.updateCurrentRequest();
                    
                    this.log(`❌ Failed: ${requestName} - ${error.message}`, 'error');
                    throw error;
                }
            }
        }
    }

    // API Request Simulator

    async simulateAPIRequest(errorType, attempt) {
        const requestTime = Math.random() * 2000 + 500; // 500-2500ms

        return new Promise((resolve, reject) => {
            setTimeout(() => {
                // Simulate different error scenarios
                switch (errorType) {
                    case 'timeout':
                        if (Math.random() < 0.7) { // 70% chance of timeout
                            reject(new Error('Request timeout'));
                        } else {
                            resolve({ data: 'Success after timeout risk', timestamp: Date.now() });
                        }
                        break;

                    case 'server-error':
                        if (Math.random() < 0.6) { // 60% chance of server error
                            reject(new Error('Internal Server Error (500)'));
                        } else {
                            resolve({ data: 'Server recovered', timestamp: Date.now() });
                        }
                        break;

                    case 'rate-limit':
                        if (attempt < 2) { // Fail first 2 attempts
                            reject(new Error('Too Many Requests (429)'));
                        } else {
                            resolve({ data: 'Rate limit cleared', timestamp: Date.now() });
                        }
                        break;

                    case 'unauthorized':
                        // Non-retryable error
                        reject(new Error('Unauthorized (401) - Invalid credentials'));
                        break;

                    case 'not-found':
                        // Non-retryable error
                        reject(new Error('Not Found (404) - Resource does not exist'));
                        break;

                    case 'bad-request':
                        // Non-retryable error
                        reject(new Error('Bad Request (400) - Invalid request format'));
                        break;

                    default:
                        resolve({ data: 'Default success response', timestamp: Date.now() });
                }
            }, requestTime);
        });
    }

    // Backoff Strategies (Pre-built)

    calculateBackoffDelay(attemptNumber) {
        let delay;
        switch (this.backoffType) {
            case 'exponential':
                delay = this.baseDelay * Math.pow(2, attemptNumber);
                break;
            case 'linear':
                delay = this.baseDelay * (attemptNumber + 1);
                break;
            case 'fixed':
                delay = this.baseDelay;
                break;
            default:
                delay = this.baseDelay;
        }
        // Add up to 20% random jitter
        const jitter = delay * 0.2 * Math.random();
        return Math.floor(delay + jitter);
    }

    // TODO 2: classify error.message. Treat 4xx-style auth/validation errors
    // (400, 401, 403, 404, 422) as non-retryable; treat 5xx, 429, timeouts,
    // and network/connection errors as retryable. Default to non-retryable.
    // Verify: each test scenario in the UI behaves per its category — 401 fails
    // immediately, 500 retries.
    isRetryableError(error) {
        if (!error || !error.message) return false;
        
        const msg = error.message.toLowerCase();

        // Treat 4xx-style auth/validation errors as non-retryable
        const nonRetryable = ['400', '401', '403', '404', '422'];
        if (nonRetryable.some(code => msg.includes(code))) {
            return false;
        }

        // Treat 5xx, 429, timeouts, and network/connection errors as retryable
        const retryable = ['500', '502', '503', '504', '429', 'timeout', 'network', 'connection'];
        if (retryable.some(term => msg.includes(term))) {
            return true;
        }

        return false; // Default to non-retryable
    }

    // TODO 4: return true if the circuit is open AND the recovery timeout has
    // not yet passed. If the timeout has passed, transition back to closed and
    // return false (let the next request through as a probe).
    // Verify: 3 consecutive failures open the circuit; the 4th call is blocked
    // instantly; after waiting the timeout, the next call goes through.
    isCircuitBreakerOpen() {
        if (this.circuitBreakerState.isOpen) {
            const timeSinceFailure = Date.now() - this.circuitBreakerState.lastFailureTime;
            if (timeSinceFailure < this.circuitBreakerState.timeout) {
                return true;
            } else {
                this.circuitBreakerState.isOpen = false;
                // Transition to half-open: next failure opens circuit immediately
                this.circuitBreakerState.failureCount = this.circuitBreakerState.threshold - 1;
                this.log('Circuit breaker timeout passed. Transitioning back to closed to probe.', 'info');
                return false;
            }
        }
        return false;
    }

    incrementCircuitBreakerFailures() {
        this.circuitBreakerState.failureCount++;
        this.circuitBreakerState.lastFailureTime = Date.now();

        if (this.circuitBreakerState.failureCount >= this.circuitBreakerState.threshold) {
            this.circuitBreakerState.isOpen = true;
            this.log(`🚨 Circuit breaker opened after ${this.circuitBreakerState.failureCount} failures`, 'error');
        }
    }

    resetCircuitBreaker() {
        this.circuitBreakerState.failureCount = 0;
        this.circuitBreakerState.isOpen = false;
        this.circuitBreakerState.lastFailureTime = null;
    }

    // Pattern Demonstrations (Pre-built)

    async demonstrateRetryPattern() {
        this.log('🔄 Demonstrating Retry with Exponential Backoff pattern...', 'info');
        this.backoffType = 'exponential';
        this.maxRetries = 3;
        this.baseDelay = 1000;
        this.updateSettingsDisplay();
        await this.testServerError();
    }

    async demonstrateCircuitBreaker() {
        this.log('🔀 Demonstrating Circuit Breaker pattern...', 'info');

        // Trigger multiple failures to open circuit breaker
        for (let i = 0; i < 3; i++) {
            try {
                await this.testServerError();
            } catch (error) {
                // Expected failures
            }
        }

        // Try request when circuit breaker is open
        try {
            await this.testServerError();
        } catch (error) {
            this.log('Circuit breaker prevented request execution', 'warning');
        }
    }

    // TODO 5: try the primary request via makeRequestWithRetry; if it throws,
    // log a fallback message and return a stub object shaped like
    // { data: ..., source: 'fallback', timestamp: Date.now(), fallback: true }.
    // Verify: clicking "Demonstrate Fallback" never bubbles an unhandled error,
    // and the stats panel shows the fallback path was used.
    async demonstrateFallback() {
        this.log('Demonstrating fallback strategy...', 'info');
        try {
            const response = await this.makeRequestWithRetry('not-found', 'Fallback Test');
            return response;
        } catch (error) {
            this.log('Primary request failed. Switching to fallback data.', 'warning');
            return {
                data: 'Default fallback response',
                source: 'fallback',
                timestamp: Date.now(),
                fallback: true
            };
        }
    }

    async demonstrateTimeout() {
        this.log('⏰ Demonstrating Timeout Handling pattern...', 'info');
        this.requestTimeout = 2000; // Short timeout
        await this.testNetworkTimeout();
    }

    // Utility Methods

    async delay(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    updateSettings() {
        this.maxRetries = parseInt(document.getElementById('maxRetries').value);
        this.baseDelay = parseInt(document.getElementById('baseDelay').value);
        this.backoffType = document.getElementById('backoffType').value;
        this.requestTimeout = parseInt(document.getElementById('requestTimeout').value);
    }

    updateSettingsDisplay() {
        document.getElementById('maxRetries').value = this.maxRetries;
        document.getElementById('baseDelay').value = this.baseDelay;
        document.getElementById('backoffType').value = this.backoffType;
        document.getElementById('requestTimeout').value = this.requestTimeout;
    }

    // UI Updates

    updateStats() {
        document.getElementById('totalRequests').textContent = this.stats.totalRequests;
        document.getElementById('successfulRequests').textContent = this.stats.successfulRequests;
        document.getElementById('failedRequests').textContent = this.stats.failedRequests;
        document.getElementById('totalRetries').textContent = this.stats.totalRetries;

        const successRate = this.stats.totalRequests > 0
            ? ((this.stats.successfulRequests / this.stats.totalRequests) * 100).toFixed(1)
            : 0;
        document.getElementById('successRate').textContent = `${successRate}%`;

        const avgResponseTime = this.stats.responseTimes.length > 0
            ? Math.round(this.stats.responseTimes.reduce((a, b) => a + b, 0) / this.stats.responseTimes.length)
            : 0;
        document.getElementById('avgResponseTime').textContent = `${avgResponseTime}ms`;
    }

    updateCurrentRequest() {
        document.getElementById('currentStatus').textContent = this.currentRequest.status;
        document.getElementById('currentStatus').className = `request-status ${this.currentRequest.status}`;

        document.getElementById('currentAttempt').textContent =
            `${this.currentRequest.attempt}/${this.currentRequest.maxAttempts}`;

        if (this.currentRequest.nextRetryTime) {
            const delay = Math.max(0, this.currentRequest.nextRetryTime - Date.now());
            document.getElementById('nextRetry').textContent = `${Math.round(delay)}ms`;
        } else {
            document.getElementById('nextRetry').textContent = '-';
        }

        // Update progress bar
        const progress = this.currentRequest.maxAttempts > 0
            ? (this.currentRequest.attempt / this.currentRequest.maxAttempts) * 100
            : 0;
        document.getElementById('progressFill').style.width = `${progress}%`;
    }

    // Logging

    log(message, type = 'info') {
        const timestamp = new Date().toLocaleTimeString();
        const logEntry = { timestamp, message, type };

        this.logEntries.push(logEntry);

        // Keep only last 50 entries
        if (this.logEntries.length > 50) {
            this.logEntries.shift();
        }

        this.renderLog();
    }

    renderLog() {
        const logContainer = document.getElementById('errorLog');
        const entries = this.logEntries.slice(-20); // Show only last 20 entries

        logContainer.innerHTML = entries.map(entry => `
            <div class="log-entry ${entry.type}">
                <span class="timestamp">${entry.timestamp}</span>
                <span class="message">${entry.message}</span>
            </div>
        `).join('');

        // Auto-scroll to bottom
        logContainer.scrollTop = logContainer.scrollHeight;
    }

    clearLog() {
        this.logEntries = [];
        document.getElementById('errorLog').innerHTML = `
            <div class="log-entry welcome">
                <span class="timestamp">Ready</span>
                <span class="message">Log cleared. Ready for new error handling tests.</span>
            </div>
        `;
    }

    exportLog() {
        const logData = this.logEntries.map(entry =>
            `${entry.timestamp} [${entry.type.toUpperCase()}] ${entry.message}`
        ).join('\n');

        const blob = new Blob([logData], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `error-log-${new Date().toISOString().slice(0, 19)}.txt`;
        a.click();
        URL.revokeObjectURL(url);

        this.log('Error log exported successfully', 'success');
    }
}

// Initialize error handler when DOM is loaded
let errorHandler;

document.addEventListener('DOMContentLoaded', () => {
    errorHandler = new ErrorHandler();
});

// Error handling utility functions for educational purposes
const ErrorUtils = {
    // Retry function with different strategies
    async retryWithBackoff(fn, maxRetries = 3, baseDelay = 1000, backoffType = 'exponential') {
        let lastError;

        for (let attempt = 0; attempt <= maxRetries; attempt++) {
            try {
                return await fn();
            } catch (error) {
                lastError = error;

                if (attempt === maxRetries) break;

                const delay = this.calculateDelay(attempt, baseDelay, backoffType);
                await new Promise(resolve => setTimeout(resolve, delay));
            }
        }

        throw lastError;
    },

    // Calculate delay based on backoff strategy
    calculateDelay(attempt, baseDelay, backoffType) {
        switch (backoffType) {
            case 'exponential':
                return baseDelay * Math.pow(2, attempt);
            case 'linear':
                return baseDelay * (attempt + 1);
            case 'fixed':
                return baseDelay;
            default:
                return baseDelay;
        }
    },

    // Timeout wrapper
    async withTimeout(promise, timeoutMs) {
        let timeoutId;
        const timeoutPromise = new Promise((_, reject) => {
            timeoutId = setTimeout(() => reject(new Error('Request timeout')), timeoutMs);
        });

        try {
            return await Promise.race([promise, timeoutPromise]);
        } finally {
            clearTimeout(timeoutId);
        }
    },

    // Circuit breaker implementation
    createCircuitBreaker(fn, threshold = 3, timeout = 30000) {
        let failureCount = 0;
        let lastFailureTime = null;
        let isOpen = false;

        return async (...args) => {
            if (isOpen) {
                const timeSinceLastFailure = Date.now() - lastFailureTime;
                if (timeSinceLastFailure < timeout) {
                    throw new Error('Circuit breaker is open');
                }
                isOpen = false; // Try half-open state
            }

            try {
                const result = await fn(...args);
                failureCount = 0; // Reset on success
                return result;
            } catch (error) {
                failureCount++;
                lastFailureTime = Date.now();

                if (failureCount >= threshold) {
                    isOpen = true;
                }

                throw error;
            }
        };
    }
};