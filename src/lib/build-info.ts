import type { BuildInfo } from './types';

declare const __BUILD_INFO__: BuildInfo | undefined;

/** Version, CI build number and commit, stamped in at build time by vite.config.ts. */
export const BUILD: BuildInfo =
	typeof __BUILD_INFO__ !== 'undefined'
		? __BUILD_INFO__
		: {
				version: '0.0.0-dev',
				buildNumber: 'local',
				commit: 'unknown',
				builtAt: new Date(0).toISOString()
			};

export const buildLabel = `v${BUILD.version} · build ${BUILD.buildNumber} · ${BUILD.commit.slice(0, 7)}`;
