import { sveltekit } from '@sveltejs/kit/vite';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

function gitSha(): string {
	if (process.env.GIT_SHA) return process.env.GIT_SHA;
	if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA;
	try {
		return execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
			.toString()
			.trim();
	} catch {
		return 'unknown';
	}
}

const build = {
	version: pkg.version as string,
	buildNumber: process.env.BUILD_NUMBER ?? process.env.GITHUB_RUN_NUMBER ?? 'local',
	commit: gitSha().slice(0, 12),
	builtAt: process.env.BUILD_DATE ?? new Date().toISOString()
};

export default defineConfig({
	plugins: [sveltekit()],
	define: {
		__BUILD_INFO__: JSON.stringify(build)
	},
	server: { port: 5173 },
	preview: { port: 4173 },
	test: {
		coverage: {
			provider: 'v8',
			include: ['src/lib/**/*.ts'],
			// Browser-only modules (maps, fetch wrappers) are exercised by the Playwright suite.
			exclude: [
				'src/lib/**/*.test.ts',
				'src/lib/**/*.d.ts',
				'src/lib/types.ts',
				'src/lib/server/db.ts',
				'src/lib/map/**',
				'src/lib/api.ts',
				'src/lib/geocode.ts',
				'src/lib/build-info.ts'
			],
			reporter: ['text-summary', 'html', 'lcov'],
			thresholds: { lines: 85, functions: 85, branches: 80, statements: 85 }
		},
		projects: [
			{
				extends: true,
				test: {
					name: 'unit',
					environment: 'node',
					include: ['src/**/*.test.ts']
				}
			},
			{
				extends: true,
				test: {
					name: 'db',
					environment: 'node',
					include: ['tests/db/**/*.test.ts'],
					pool: 'forks',
					poolOptions: { forks: { singleFork: true } },
					testTimeout: 20000
				}
			}
		]
	}
});
