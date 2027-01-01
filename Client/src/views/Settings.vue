<template>
	<div class="settings">
		<v-card class="settings-card">
			<div class="search-bar">
				<v-card-title>
					Settings
				</v-card-title>
				<v-text-field
					v-model="search.query.value"
					:hint="searchStatus"
					persistent-hint
					clearable
					autocomplete="off"
					role="searchbox"
					label="Search settings"
					prepend-inner-icon="mdi-magnify"
					density="compact"
					@keydown.esc="search.query.value = ''"
				/>
				<div
					class="d-sr-only"
					role="status"
				>
					{{ searchStatus }}
				</div>
			</div>

			<div :class="mdAndUp ? 'd-flex' : ''">
				<v-tabs
					v-model="tab"
					:direction="mdAndUp ? 'vertical' : 'horizontal'"
					:show-arrows="!mdAndUp"
					color="primary"
				>
					<template
						v-for="section in sections"
						:key="section.value"
					>
						<div
							v-if="section.group && mdAndUp"
							aria-hidden="true"
							class="settings-group text-medium-emphasis"
						>
							{{ section.group }}
						</div>
						<v-tab
							:value="section.value"
							:prepend-icon="section.icon"
							:text="section.title"
							:class="tabClass(section.value)"
						>
							<template
								v-if="changedSections.has(section.value) || incompleteSections.has(section.value)"
								#append
							>
								<v-icon
									:color="incompleteSections.has(section.value) ? 'error' : 'warning'"
									:aria-label="incompleteSections.has(section.value) ? 'A value is missing' : 'Unsaved changes'"
									icon="mdi-circle"
									size="8"
								/>
							</template>
						</v-tab>
					</template>
				</v-tabs>

				<!-- What someone changes before the settings are there would be lost -->
				<v-tabs-window
					v-model="tab"
					class="flex-grow-1"
					:inert="isLoading && !isLoaded"
				>
					<v-tabs-window-item
						eager
						value="playback"
						data-tab="playback"
					>
						<v-card-text>
							<SettingItem section="playback">
								<div class="text-subtitle-1 mb-1">
									When the queue is empty
								</div>
								<v-checkbox
									v-model="useRandomPlaylist"
									hide-details
									label="Uses a random video from the Random Playlist"
									@change="toggleCheckbox('useRandomPlaylist')"
								/>
								<v-checkbox
									v-model="useEntireRandomPlaylist"
									hide-details
									label="Uses an entire random playlist"
									@change="toggleCheckbox('useEntireRandomPlaylist')"
								/>
							</SettingItem>
							<v-divider class="my-4" />
							<SettingItem section="playback">
								<v-select
									v-model="selectedVideoQuality"
									:items="videoQualityOptions"
									item-title="name"
									item-value="quality"
									persistent-hint
									hint="Will be applied to the next video"
									label="Max. Video Quality"
									class="mb-2"
								/>
							</SettingItem>
							<SettingItem section="playback">
								<v-select
									v-model="youtubePlaybackMode"
									:items="playbackModeOptions"
									item-title="name"
									item-value="mode"
									persistent-hint
									hint="Streaming starts instantly; downloading fetches videos to disk before they play"
									label="YouTube Playback"
									class="mb-2"
								/>
							</SettingItem>
							<SettingItem section="playback">
								<v-select
									v-model="prefetchQueueAmount"
									:items="prefetchOptions"
									persistent-hint
									:hint="youtubePlaybackMode === 'download' ? 'How many upcoming videos to pre-download in advance' : 'How many upcoming videos to prepare streams for in advance'"
									label="Queue Caching Look-Ahead Amount"
								/>
							</SettingItem>

							<SettingItem section="playback">
								<v-switch
									v-model="localMediaFallback"
									:disabled="!settingsData.local_video_count"
									color="primary"
									hide-details
									class="mt-2"
									label="Play local videos while YouTube playback is broken"
								/>
								<div class="text-caption text-medium-emphasis">
									<template v-if="settingsData.local_video_count">
										Plays random videos from your {{ settingsData.local_video_count }} local videos until you fix the problem or skip to the next video.
									</template>
									<template v-else>
										Add videos under Local Media first.
									</template>
								</div>
							</SettingItem>
						</v-card-text>
					</v-tabs-window-item>

					<v-tabs-window-item
						eager
						value="youtube-access"
						data-tab="youtube-access"
					>
						<v-card-text>
							<SettingItem section="youtube-access">
								<div class="text-subtitle-1 mb-2">
									YouTube cookies
								</div>
								<v-alert
									v-if="cookieAlert"
									:color="cookieAlert.color"
									:icon="cookieAlert.icon"
									variant="tonal"
									density="compact"
								>
									{{ cookieAlert.text }}
									<div class="d-flex flex-wrap ga-2 mt-2">
										<v-btn
											variant="tonal"
											size="small"
											prepend-icon="mdi-cookie-edit"
											@click="openCookiesDialog"
										>
											{{ cookieStatus.state === 'missing' ? 'Add cookies' : 'Manage cookies' }}
										</v-btn>
										<v-btn
											v-if="cookieStatus.file_exists"
											:loading="isDeletingCookies"
											variant="text"
											size="small"
											color="error"
											prepend-icon="mdi-delete"
											@click="deleteCookies"
										>
											Delete cookies.txt
										</v-btn>
									</div>
								</v-alert>
								<v-alert
									color="info"
									icon="mdi-lightbulb-on-outline"
									variant="tonal"
									density="compact"
									class="mt-3"
								>
									<strong>Use a second YouTube account, not your normal one.</strong>
									YouTube keeps replacing the cookies of an account that is open in a browser. The ones you saved here then stop working, and so do your videos.
									So go back to your normal account right after exporting, and don't open the second one again.
								</v-alert>
							</SettingItem>

							<v-divider class="my-4" />
							<SettingItem
								section="youtube-access"
								keywords="version"
							>
								<div class="text-subtitle-1 mb-1">
									yt-dlp
								</div>
								<div class="text-body-2 mb-2">
									<template v-if="ytdlp?.version">
										Version {{ ytdlp.version }}, {{ ytdlp.source === 'system' ? 'installed by your system' : 'installed by AOTV' }}
									</template>
									<span
										v-else-if="ytdlp"
										class="text-error"
									>
										yt-dlp was not found.{{ ytdlp.supported ? '' : ' Install it with your package manager.' }}
									</span>
								</div>
								<div class="text-caption text-medium-emphasis mb-2">
									<template v-if="ytdlp?.source === 'system'">
										Keep it current with your package manager, since YouTube changes often break older versions.
									</template>
									<template v-else>
										Updates together with AlwaysOnTV under Updates.
									</template>
								</div>
								<v-btn
									v-if="ytdlp?.source === 'missing' && ytdlp.supported"
									:loading="isUpdatingYtDlp"
									variant="tonal"
									size="small"
									prepend-icon="mdi-download"
									@click="updateYtDlp"
								>
									Install yt-dlp
								</v-btn>
							</SettingItem>
						</v-card-text>
					</v-tabs-window-item>

					<v-tabs-window-item
						eager
						value="local-media"
						data-tab="local-media"
					>
						<v-card-subtitle>
							Paths the server will scan for local video files.
						</v-card-subtitle>
						<v-card-text>
							<SettingItem
								section="local-media"
								keywords="local media videos files folder"
							>
								<v-row
									v-for="(path, index) in localBasePaths"
									:key="index"
									density="compact"
									align="center"
								>
									<v-col cols="10">
										<v-text-field
											v-model="localBasePaths[index]"
											:label="`Path ${index + 1}`"
											density="compact"
											hide-details="auto"
											placeholder="/path/to/your/videos"
										/>
									</v-col>
									<v-col cols="2">
										<v-btn
											icon="mdi-delete-outline"
											variant="text"
											size="small"
											title="Remove Path"
											@click="removePath(index)"
										/>
									</v-col>
								</v-row>
								<v-row density="compact">
									<v-col class="d-flex">
										<v-btn
											variant="tonal"
											prepend-icon="mdi-plus"
											@click="addPath"
										>
											Add path
										</v-btn>
									</v-col>
								</v-row>
							</SettingItem>
						</v-card-text>
					</v-tabs-window-item>

					<v-tabs-window-item
						eager
						value="twitch"
						data-tab="twitch"
					>
						<v-card-subtitle>
							Channel: {{ channelNameAndLogin }}
						</v-card-subtitle>
						<v-card-text>
							<SettingItem
								section="twitch"
								keywords="twitch"
							>
								<v-checkbox
									v-model="twitchEnabled"
									hide-details
									label="Enabled"
								/>
							</SettingItem>
							<SettingItem section="twitch">
								<v-text-field
									v-model="streamingTitle"
									:disabled="!twitchEnabled"
									label="Streaming Title"
									hide-details
									hint="If you want to use the video title in your streaming title use this: {{videoTitle}}"
								/>
							</SettingItem>
							<SettingItem section="twitch">
								<v-text-field
									v-model="clientID"
									:disabled="!twitchEnabled"
									class="my-2"
									:append-icon="showClientID ? 'mdi-eye' : 'mdi-eye-off'"
									:type="showClientID ? 'text' : 'password'"
									label="Client ID"
									hide-details
									@click:append="showClientID = !showClientID"
								/>
							</SettingItem>
							<SettingItem section="twitch">
								<v-text-field
									v-model="clientSecret"
									:disabled="!twitchEnabled"
									class="my-2"
									:append-icon="showClientSecret ? 'mdi-eye' : 'mdi-eye-off'"
									:type="showClientSecret ? 'text' : 'password'"
									label="Client Secret"
									hide-details
									@click:append="showClientSecret = !showClientSecret"
								/>
							</SettingItem>
							<SettingItem section="twitch">
								<v-btn
									color="twitch"
									variant="flat"
									prepend-icon="mdi-twitch"
									:loading="isAuthenticating === 'twitch'"
									:disabled="!canAuthenticate || !twitchEnabled"
									class="my-2"
									@click="openAuth('twitch')"
								>
									Connect With Twitch
								</v-btn>
								<v-expansion-panels class="my-2">
									<v-expansion-panel class="setup-guide setup-guide--twitch">
										<v-expansion-panel-title>
											<v-icon icon="mdi-twitch" />
											How to set up Twitch
										</v-expansion-panel-title>
										<v-expansion-panel-text>
											<ol class="ml-4 text-body-2">
												<li class="mb-2">
													Open the <a
														href="https://dev.twitch.tv/console/apps"
														target="_blank"
														rel="noopener"
													>Twitch Developer Console</a> and register a new application.
												</li>
												<li class="mb-2">
													Set its OAuth Redirect URL to <code>{{ twitchCallbackURL }}</code>.
												</li>
												<li>
													Enter the Client ID and Client Secret, save, then click <strong>Connect With Twitch</strong>.
												</li>
											</ol>
										</v-expansion-panel-text>
									</v-expansion-panel>
								</v-expansion-panels>
							</SettingItem>
						</v-card-text>
					</v-tabs-window-item>

					<v-tabs-window-item
						eager
						value="youtube"
						data-tab="youtube"
					>
						<v-card-subtitle>
							Channel: {{ settingsData.youtube?.connected ? (settingsData.youtube.channel?.title ?? 'Connected') : 'Not connected' }}
						</v-card-subtitle>
						<v-card-text>
							<SettingItem
								section="youtube"
								keywords="youtube"
							>
								<v-checkbox
									v-model="youtubeEnabled"
									hide-details
									label="Enabled"
								/>
							</SettingItem>
							<SettingItem section="youtube">
								<v-text-field
									v-model="youtubeTitle"
									:disabled="!youtubeEnabled"
									maxlength="100"
									label="Streaming Title"
									hide-details
									hint="If you want to use the video title in your streaming title use this: {{videoTitle}}"
								/>
								<v-alert
									v-if="settingsData.youtube?.last_error"
									color="error"
									variant="tonal"
									density="compact"
									class="my-2"
								>
									Last title update failed: {{ settingsData.youtube.last_error }}
								</v-alert>
								<div class="text-caption text-medium-emphasis my-2">
									YouTube titles can be up to 100 characters long, and YouTube allows about 190 title changes per day.
								</div>
							</SettingItem>
							<SettingItem section="youtube">
								<v-text-field
									v-model="youtubeClientID"
									:disabled="!youtubeEnabled"
									class="my-2"
									:append-icon="showYouTubeClientID ? 'mdi-eye' : 'mdi-eye-off'"
									:type="showYouTubeClientID ? 'text' : 'password'"
									label="Client ID"
									hide-details
									@click:append="showYouTubeClientID = !showYouTubeClientID"
								/>
							</SettingItem>
							<SettingItem section="youtube">
								<v-text-field
									v-model="youtubeClientSecret"
									:disabled="!youtubeEnabled"
									class="my-2"
									:append-icon="showYouTubeClientSecret ? 'mdi-eye' : 'mdi-eye-off'"
									:type="showYouTubeClientSecret ? 'text' : 'password'"
									label="Client Secret"
									hide-details
									@click:append="showYouTubeClientSecret = !showYouTubeClientSecret"
								/>
							</SettingItem>
							<SettingItem section="youtube">
								<v-btn
									color="youtube"
									variant="flat"
									prepend-icon="mdi-youtube"
									:loading="isAuthenticating === 'youtube'"
									:disabled="!youtubeCredentialsSaved || !youtubeEnabled"
									class="my-2"
									@click="openAuth('youtube')"
								>
									Connect With YouTube
								</v-btn>
								<v-expansion-panels class="my-2">
									<v-expansion-panel class="setup-guide setup-guide--youtube">
										<v-expansion-panel-title>
											<v-icon icon="mdi-youtube" />
											How to set up YouTube
										</v-expansion-panel-title>
										<v-expansion-panel-text>
											<ol class="ml-4 text-body-2">
												<li class="mb-2">
													<a
														href="https://console.cloud.google.com/projectcreate"
														target="_blank"
														rel="noopener"
													>Create a Google Cloud project</a>.
												</li>
												<li class="mb-2">
													<a
														href="https://console.cloud.google.com/apis/library/youtube.googleapis.com"
														target="_blank"
														rel="noopener"
													>Enable the YouTube Data API v3</a> for it.
												</li>
												<li class="mb-2">
													Set up the <a
														href="https://console.cloud.google.com/auth/overview"
														target="_blank"
														rel="noopener"
													>OAuth consent screen</a> with the user type <strong>External</strong>, then set its publishing status to
													<strong>In production</strong>. In "Testing", Google ends the login after 7 days.
												</li>
												<li class="mb-2">
													<a
														href="https://console.cloud.google.com/apis/credentials"
														target="_blank"
														rel="noopener"
													>Create an OAuth client ID</a> of type <strong>Web application</strong> with this redirect URI:
													<code>{{ youtubeCallbackURL }}</code>
												</li>
												<li>
													Enter the Client ID and Client Secret, save, then click <strong>Connect With YouTube</strong>.
													Google warns that the app is unverified; that is expected for your own app.
												</li>
											</ol>
											<p class="text-caption mt-2">
												Google only accepts <code>localhost</code> or https redirect URIs, so connect from the machine AlwaysOnTV runs on.
											</p>
										</v-expansion-panel-text>
									</v-expansion-panel>
								</v-expansion-panels>
							</SettingItem>
						</v-card-text>
					</v-tabs-window-item>

					<v-tabs-window-item
						eager
						value="stream-info"
						data-tab="stream-info"
					>
						<v-card-subtitle>
							Title, game, times and more for OBS texts, overlays and chat bots.
						</v-card-subtitle>
						<v-card-text>
							<SettingItem section="stream-info">
								<v-switch
									v-model="streamInfo.files_enabled"
									color="primary"
									hide-details
									label="Write text files"
								/>
								<div class="text-caption text-medium-emphasis mb-2">
									One file per value, such as title.txt. In OBS, add a text source and let it read from the file.
								</div>
								<v-text-field
									v-if="streamInfo.files_enabled"
									:model-value="settingsData.stream_info_folder"
									readonly
									label="Folder"
									hint="On the machine AlwaysOnTV runs on. If OBS runs on another one, use the web address."
									persistent-hint
									append-inner-icon="mdi-content-copy"
									@click:append-inner="copyText(settingsData.stream_info_folder)"
								/>
							</SettingItem>
							<SettingItem
								section="stream-info"
								keywords="url json bot key show hide"
							>
								<v-switch
									v-model="streamInfo.web_enabled"
									color="primary"
									hide-details
									label="Web address"
								/>
								<div class="text-caption text-medium-emphasis mb-2">
									For chat bots and your own overlays. Everyone who has the address can read the stream info, but change nothing.
								</div>
								<template v-if="streamInfo.web_enabled && settingsData.stream_info?.web_enabled">
									<v-text-field
										:model-value="showStreamInfoKey ? streamInfoURL : hideKey(streamInfoURL)"
										readonly
										:append-icon="showStreamInfoKey ? 'mdi-eye' : 'mdi-eye-off'"
										label="Address"
										hint="If the bot runs on another machine, replace localhost with this machine's IP address"
										persistent-hint
										append-inner-icon="mdi-content-copy"
										@click:append="showStreamInfoKey = !showStreamInfoKey"
										@click:append-inner="copyText(streamInfoURL)"
									/>
									<v-btn
										variant="tonal"
										size="small"
										prepend-icon="mdi-refresh"
										class="my-3"
										@click="renewStreamInfoKey"
									>
										New address
									</v-btn>
								</template>
								<div
									v-else-if="streamInfo.web_enabled"
									class="text-caption"
								>
									Save to get the address.
								</div>
							</SettingItem>
							<SettingItem
								section="stream-info"
								keywords="json file path website"
							>
								<v-switch
									v-model="streamInfo.schedule_enabled"
									color="primary"
									hide-details
									label="Schedule"
								/>
								<div class="text-caption text-medium-emphasis mb-2">
									A JSON file with everything that plays next, for your website or your own tools. Random videos are chosen up to
									24 hours ahead and then play in exactly that order.
								</div>
								<v-text-field
									v-if="streamInfo.schedule_enabled"
									:model-value="settingsData.schedule_path"
									readonly
									label="Schedule file"
									hint="With the web address turned on, it is also available there under /schedule."
									persistent-hint
									append-inner-icon="mdi-content-copy"
									@click:append-inner="copyText(settingsData.schedule_path)"
								/>
							</SettingItem>
							<template v-if="streamInfo.files_enabled || streamInfo.web_enabled">
								<v-divider class="my-4" />
								<SettingItem
									section="stream-info"
									keywords="now-playing.txt template"
								>
									<v-text-field
										v-model="streamInfo.template"
										maxlength="300"
										label="Now playing"
										hint="The text of now-playing.txt. Click a value below to add it."
										persistent-hint
									/>
									<ul class="template-values mt-3">
										<li
											v-for="[name, meaning] in templateValues"
											:key="name"
										>
											<v-btn
												variant="tonal"
												size="small"
												:aria-label="`Add ${name}: ${meaning}`"
												@click="addTemplateValue(name)"
											>
												{{ placeholder(name) }}
											</v-btn>
											<span class="text-caption text-medium-emphasis">{{ meaning }}</span>
										</li>
									</ul>
								</SettingItem>
								<p class="text-caption text-medium-emphasis mt-4">
									Choose how dates and times look under Date and Time. The JSON always uses the standard formats.
								</p>
							</template>
						</v-card-text>
					</v-tabs-window-item>

					<v-tabs-window-item
						eager
						value="obs"
						data-tab="obs"
					>
						<v-card-subtitle>
							Show the player in OBS or other streaming software as a browser source.
						</v-card-subtitle>
						<v-card-text>
							<SettingItem
								section="obs"
								keywords="player url link copy show hide key new delete drag"
							>
								<v-text-field
									v-if="playerLink"
									:model-value="showPlayerKey ? playerLink : hideKey(playerLink)"
									readonly
									:append-icon="showPlayerKey ? 'mdi-eye' : 'mdi-eye-off'"
									label="Player link"
									hint="If OBS runs on another machine, replace localhost with this machine's IP address. Anyone with this link can open the player."
									persistent-hint
									@click:append="showPlayerKey = !showPlayerKey"
								/>
								<p v-else>
									A player link needs no password and shows only the video. It keeps working when you change your web password.
								</p>
								<div class="d-flex flex-wrap ga-2 mt-4">
									<template v-if="playerLink">
										<v-btn
											color="primary"
											variant="flat"
											prepend-icon="mdi-content-copy"
											@click="copyText(playerLink)"
										>
											Copy
										</v-btn>
										<v-btn
											:href="obsURL"
											variant="tonal"
											prepend-icon="mdi-cursor-move"
											@dragstart="dragPlayerLink"
											@click.prevent="showSnackbar('Hold the mouse button and drag this into the OBS window.')"
										>
											Drag me into OBS
										</v-btn>
										<v-btn
											:loading="isChangingLink"
											variant="text"
											prepend-icon="mdi-refresh"
											@click="createPlayerLink"
										>
											New link
										</v-btn>
										<v-btn
											:loading="isChangingLink"
											color="error"
											variant="text"
											prepend-icon="mdi-delete-outline"
											@click="deletePlayerLink"
										>
											Delete link
										</v-btn>
									</template>
									<v-btn
										v-else
										:disabled="!isLoaded"
										:loading="isChangingLink"
										color="primary"
										variant="flat"
										prepend-icon="mdi-link-variant-plus"
										@click="createPlayerLink"
									>
										Create player link
									</v-btn>
								</div>
							</SettingItem>
							<SettingItem section="obs">
								<div class="text-subtitle-1 mt-6 mb-2">
									Quick setup
								</div>
								<ol class="ml-5 text-body-2">
									<li class="mb-3">
										{{ playerLink ? 'Copy the player link above.' : 'Create a player link above and copy it.' }}
									</li>
									<li class="mb-3">
										In OBS, add a <strong>Browser</strong> source. Paste the link and set the size to {{ obsSize }} (your Max. Video Quality).
										You can also drag the button above into the OBS window, which does both for you.
									</li>
									<li>
										Tick <strong>Control audio via OBS</strong> in the properties of the source.
									</li>
								</ol>
							</SettingItem>
							<SettingItem section="obs">
								<v-text-field
									:model-value="obsURL"
									readonly
									label="Player URL with login"
									hint="Asks for your web password in OBS. Press k in the player to hide the navigation and the controls."
									persistent-hint
									append-inner-icon="mdi-content-copy"
									class="mt-6"
									@click:append-inner="copyText(obsURL)"
								/>
							</SettingItem>
						</v-card-text>
					</v-tabs-window-item>

					<v-tabs-window-item
						eager
						value="automation"
						data-tab="automation"
					>
						<v-card-text>
							<SettingItem
								section="automation"
								keywords="page permissions full access connected"
							>
								<div class="text-subtitle-1 mb-2">
									Let AlwaysOnTV control OBS
								</div>
								<v-alert
									:color="obsAlert.color"
									:icon="obsAlert.icon"
									variant="tonal"
									density="compact"
									class="mb-4"
								>
									{{ obsAlert.text }}
								</v-alert>
							</SettingItem>

							<SettingItem
								section="automation"
								:keywords="obs.restart_enabled ? '' : 'hours minutes seconds stay offline wait until the current video has ended'"
							>
								<v-switch
									v-model="obs.restart_enabled"
									color="primary"
									hide-details
									label="Restart the stream on a schedule"
								/>
								<div class="text-caption text-medium-emphasis mb-2">
									Stops the stream, waits until it is completely off and starts it again, every time it has been live for this long.
								</div>
							</SettingItem>
							<template v-if="obs.restart_enabled">
								<SettingItem
									section="automation"
									keywords="youtube twitch recommended limit"
								>
									<div class="text-subtitle-2 mb-1">
										Restart after
									</div>
									<div class="d-flex flex-wrap ga-2">
										<v-number-input
											v-model="obsRestartHours"
											:min="0"
											:max="167"
											:error="!obs.restart_minutes"
											label="Hours"
											min-width="140"
										/>
										<v-number-input
											v-model="obsRestartMinutes"
											:min="0"
											:max="59"
											:error="!obs.restart_minutes"
											label="Minutes"
											min-width="140"
										/>
									</div>
									<v-alert
										v-for="tip in restartTips"
										:key="tip.service"
										:color="tip.color"
										:icon="tip.icon"
										variant="tonal"
										density="compact"
										class="brand-tip mt-3"
									>
										<strong>Recommended for {{ tip.service }}: {{ tip.time }}.</strong>
										{{ tip.text }}
									</v-alert>
								</SettingItem>
								<SettingItem section="automation">
									<div class="text-subtitle-2 mb-1">
										Stay offline before starting again
									</div>
									<v-number-input
										v-model="obs.restart_pause_seconds"
										:min="10"
										:max="600"
										label="Seconds"
										hint="How long the stream stays off, from 10 to 600 seconds"
										persistent-hint
									/>
								</SettingItem>
								<SettingItem section="automation">
									<v-switch
										v-model="obs.restart_wait_enabled"
										color="primary"
										persistent-hint
										hint="The next video starts from the beginning when the stream is back"
										label="Wait until the current video has ended"
										class="ml-4 mt-2"
									/>
									<v-number-input
										v-if="obs.restart_wait_enabled"
										v-model="obs.restart_max_wait_minutes"
										:min="1"
										:max="1440"
										label="Wait at most (minutes)"
										hint="Then the stream restarts in the middle of the video. It can be live for this much longer, so choose a shorter time above to stay under the limits of YouTube and Twitch."
										persistent-hint
										class="ml-4 mt-2"
									/>
								</SettingItem>
							</template>

							<SettingItem section="automation">
								<v-switch
									v-model="obs.auto_start_enabled"
									color="primary"
									hide-details
									label="Start the stream again when it ends unexpectedly"
								/>
								<div class="text-caption text-medium-emphasis mb-2">
									For example when Twitch ends it after 48 hours, or when the connection breaks for longer than OBS tries to reconnect.
									Tries for 10 minutes. A stream that you stop yourself stays off.
								</div>
							</SettingItem>

							<SettingItem
								section="automation"
								:keywords="obs.fallback_enabled ? '' : 'fallback scene name switch back automatically when videos play again'"
							>
								<v-switch
									v-model="obs.fallback_enabled"
									color="primary"
									hide-details
									label="Switch the scene when videos stop playing"
								/>
								<div class="text-caption text-medium-emphasis mb-2">
									OBS switches to another scene when no video has played for 5 minutes. After you fix the problem, click Resolved
									in the banner at the top of AlwaysOnTV to switch back.
								</div>
							</SettingItem>
							<SettingItem
								section="automation"
								keywords="fallback"
							>
								<v-combobox
									v-if="obs.fallback_enabled"
									:model-value="obs.fallback_scene"
									:items="state.obs?.player?.scenes ?? []"
									:error="!obs.fallback_scene"
									:hint="obsSceneHint"
									persistent-hint
									clearable
									label="Scene name"
									@update:model-value="value => obs.fallback_scene = (value ?? '').trim()"
								/>
							</SettingItem>
							<SettingItem section="automation">
								<v-switch
									v-if="obs.fallback_enabled"
									v-model="obs.auto_resolve_enabled"
									color="primary"
									persistent-hint
									hint="Returns to the previous scene without a click, once videos have played for 30 seconds"
									label="Switch back automatically when videos play again"
									class="ml-4 mt-2"
								/>
							</SettingItem>
						</v-card-text>
					</v-tabs-window-item>

					<v-tabs-window-item
						eager
						value="formats"
						data-tab="formats"
					>
						<v-card-subtitle>
							How dates and times look, here and in the text files of the stream info.
						</v-card-subtitle>
						<v-card-text>
							<SettingItem
								section="formats"
								keywords="day month year"
							>
								<v-select
									v-model="chosenFormats.date"
									:items="dateOptions"
									label="Date format"
									class="mb-2"
								/>
							</SettingItem>
							<SettingItem
								section="formats"
								keywords="am pm"
							>
								<v-select
									v-model="chosenFormats.clock"
									:items="clockOptions"
									label="Clock"
									class="mb-2"
								/>
							</SettingItem>
							<SettingItem
								section="formats"
								keywords="calendar"
							>
								<v-select
									v-model="chosenFormats.week_start"
									:items="weekOptions"
									label="First day of the week"
									hint="Where the calendar starts when you pick a date"
									persistent-hint
								/>
							</SettingItem>
						</v-card-text>
					</v-tabs-window-item>

					<v-tabs-window-item
						eager
						value="notifications"
						data-tab="notifications"
					>
						<v-card-text>
							<SettingItem
								section="notifications"
								:keywords="notifications.discord_enabled ? '' : `url test ping mention user role id ${notificationTypes.map(type => `${type.title} ${type.text}`).join(' ')}`"
							>
								<v-switch
									v-model="notifications.discord_enabled"
									color="primary"
									hide-details
									label="Send messages to Discord"
								/>
								<div class="text-caption text-medium-emphasis mb-2">
									In Discord, open the settings of a channel, then Integrations &gt; Webhooks. Create a webhook and copy its URL.
								</div>
							</SettingItem>
							<template v-if="notifications.discord_enabled">
								<SettingItem section="notifications">
									<v-text-field
										v-model.trim="notifications.discord_webhook_url"
										:append-icon="showWebhook ? 'mdi-eye' : 'mdi-eye-off'"
										:type="showWebhook ? 'text' : 'password'"
										:error="!isWebhookValid"
										hint="Keep it secret: everyone with this URL can post to your channel"
										persistent-hint
										autocomplete="off"
										placeholder="https://discord.com/api/webhooks/..."
										label="Webhook URL"
										@click:append="showWebhook = !showWebhook"
									/>
								</SettingItem>
								<SettingItem
									section="notifications"
									keywords="mention user role id"
								>
									<v-switch
										v-model="notifications.ping_enabled"
										color="primary"
										persistent-hint
										hint="Choose below which messages ping. Good news, like a stream that is live again, never does."
										label="Ping me or a role"
									/>
								</SettingItem>
								<SettingItem
									section="notifications"
									keywords="ping mention"
								>
									<div
										v-if="notifications.ping_enabled"
										class="d-flex flex-wrap ga-2 mt-2"
									>
										<v-select
											v-model="notifications.ping_type"
											:items="[{ title: 'A user', value: 'user' }, { title: 'A role', value: 'role' }]"
											label="Who to ping"
											min-width="140"
											max-width="180"
										/>
										<v-text-field
											v-model.trim="notifications.ping_id"
											:error="!isPingValid"
											:label="notifications.ping_type === 'role' ? 'Role ID' : 'User ID'"
											:hint="notifications.ping_type === 'role'
												? 'Turn on Developer Mode in Discord under Settings > Advanced. Then right-click the role in the server settings and copy its ID.'
												: 'Turn on Developer Mode in Discord under Settings > Advanced. Then right-click your name and copy your user ID.'"
											persistent-hint
											autocomplete="off"
											inputmode="numeric"
											min-width="240"
										/>
									</div>
								</SettingItem>
								<SettingItem section="notifications">
									<v-btn
										:disabled="!isWebhookValid || (notifications.ping_enabled && !isPingValid)"
										:loading="isTestingWebhook"
										variant="tonal"
										size="small"
										prepend-icon="mdi-send"
										class="my-3"
										@click="testWebhook"
									>
										Send test message
									</v-btn>
								</SettingItem>

								<div class="text-subtitle-2 mt-2">
									Send a message when
								</div>
								<SettingItem
									v-for="type in notificationTypes"
									:key="type.key"
									section="notifications"
								>
									<v-switch
										v-model="notifications[type.key]"
										:label="type.title"
										:hint="type.text"
										persistent-hint
										color="primary"
									/>
									<v-checkbox
										v-if="notifications.ping_enabled && notifications[type.key]"
										v-model="notifications[`ping_${type.key}`]"
										:aria-label="`Ping: ${type.title}`"
										label="Ping"
										density="compact"
										hide-details
										class="ml-4"
									/>
								</SettingItem>
							</template>
						</v-card-text>
					</v-tabs-window-item>

					<v-tabs-window-item
						eager
						value="security"
						data-tab="security"
					>
						<v-card-text>
							<SettingItem section="security">
								<v-switch
									v-model="passwordEnabled"
									color="primary"
									hide-details
									label="Require a password to open the web interface"
								/>
							</SettingItem>
							<SettingItem section="security">
								<v-text-field
									v-model="newPassword"
									:disabled="!passwordEnabled"
									:append-icon="showNewPassword ? 'mdi-eye' : 'mdi-eye-off'"
									:type="showNewPassword ? 'text' : 'password'"
									:hint="passwordRequired ? 'Set a password to turn protection on' : 'Leave empty to keep the current password'"
									:error="passwordRequired"
									persistent-hint
									autocomplete="new-password"
									label="New Password"
									class="my-2"
									@click:append="showNewPassword = !showNewPassword"
								/>
							</SettingItem>
						</v-card-text>
					</v-tabs-window-item>

					<v-tabs-window-item
						eager
						value="updates"
						data-tab="updates"
					>
						<v-card-subtitle>
							Installed version: v{{ settingsData.version }}
						</v-card-subtitle>
						<v-card-text>
							<SettingItem section="updates">
								<v-switch
									v-model="updateCheckEnabled"
									color="primary"
									hide-details
									label="Notify me when a new AlwaysOnTV version is released"
								/>
							</SettingItem>
							<SettingItem
								section="updates"
								keywords="pre-release prerelease nightly preview"
							>
								<v-switch
									v-model="updateCheckBeta"
									:disabled="!updateCheckEnabled"
									color="primary"
									hide-details
									label="Also offer beta versions"
								/>
								<div class="text-caption text-medium-emphasis">
									Beta versions bring new features early, but may still have bugs. Auto Update saves a copy of your data in the folder
									<code>backups</code> first, so you can go back to your older version.
									<a
										:href="GO_BACK_URL"
										target="_blank"
										rel="noopener"
									>How to go back</a>
								</div>
							</SettingItem>

							<v-divider class="my-4" />
							<SettingItem section="updates">
								<div class="text-subtitle-1 mb-1">
									Update packages
								</div>
								<div class="text-caption text-medium-emphasis mb-2">
									Updates the server and web interface packages{{ ytdlp?.source === 'managed' ? ' and yt-dlp' : '' }}, then restarts AlwaysOnTV.
									Try this first when YouTube playback stops working. New AlwaysOnTV versions still come through the release banner.
								</div>
								<v-btn
									:loading="selfUpdate.isUpdating.value"
									variant="tonal"
									size="small"
									prepend-icon="mdi-update"
									@click="selfUpdate.startSelfUpdate"
								>
									{{ ytdlp?.source === 'managed' ? 'Update packages & yt-dlp' : 'Update packages' }}
								</v-btn>
								<div
									v-if="selfUpdate.isUpdating.value && selfUpdate.status.value?.step"
									class="text-caption mt-2"
								>
									{{ selfUpdate.status.value.step }}...
								</div>
								<div
									v-for="note in selfUpdate.status.value?.notes ?? []"
									:key="note"
									class="text-caption mt-2"
								>
									{{ note }}
								</div>
								<div
									v-if="selfUpdate.error.value"
									class="text-caption text-error mt-2"
								>
									Update failed, nothing was changed: {{ selfUpdate.error.value }}
								</div>
							</SettingItem>

							<v-divider class="my-4" />
							<SettingItem
								section="updates"
								keywords="support recommend"
							>
								<StarBanner permanent />
							</SettingItem>
						</v-card-text>
					</v-tabs-window-item>
				</v-tabs-window>
			</div>

			<v-card-actions class="save-bar">
				<v-btn
					variant="text"
					prepend-icon="mdi-book-open-variant"
					:href="guide.href"
					:aria-label="`Open guide: ${guide.title}`"
					target="_blank"
					rel="noopener"
				>
					<span class="hide-on-phone">Open&nbsp;</span>Guide
				</v-btn>
				<span
					v-if="incompleteSections.size"
					class="text-caption text-error mr-2"
				>
					A value is missing under {{ sections.filter(section => incompleteSections.has(section.value)).map(section => section.title).join(', ') }}
				</span>
				<span
					v-else-if="canSave"
					class="text-caption text-warning mr-2"
				>
					Unsaved changes
				</span>
				<v-btn
					class="px-4"
					color="primary"
					variant="flat"
					prepend-icon="mdi-content-save-outline"
					:disabled="!canSave"
					:loading="isLoading"
					@click="saveSettings"
				>
					Save
				</v-btn>
			</v-card-actions>
		</v-card>
	</div>

	<v-dialog
		v-model="cookiesDialog"
		max-width="720"
	>
		<v-card title="YouTube cookies">
			<v-card-text>
				<ol class="ml-4">
					<li class="mb-2">
						Install a browser extension that exports cookies in Netscape format, for example "Get cookies.txt LOCALLY", and allow it in private windows.
					</li>
					<li class="mb-2">
						Open a private window and log into YouTube with a second account, not your normal one.
					</li>
					<li class="mb-2">
						In the same tab, open <code>youtube.com/robots.txt</code> and export the cookies with the extension.
					</li>
					<li class="mb-2">
						Close the private window right away, without logging out. Don't open this account in a browser again, or the cookies stop working.
					</li>
					<li>
						Choose the exported file below, or paste its contents. It replaces <code>cookies.txt</code> in the <code>data</code> folder.
					</li>
				</ol>

				<v-expansion-panels
					v-if="cookieStatus?.count"
					class="mt-4"
				>
					<v-expansion-panel :title="`Current cookies (${cookieStatus.count}), values hidden`">
						<v-expansion-panel-text>
							<v-table density="compact">
								<thead>
									<tr>
										<th>Name</th>
										<th>Value</th>
										<th>Expires</th>
									</tr>
								</thead>
								<tbody>
									<tr
										v-for="cookie in cookieStatus.cookies"
										:key="`${cookie.domain}/${cookie.name}`"
									>
										<td>{{ cookie.name }}</td>
										<td class="text-medium-emphasis">
											••••••••
										</td>
										<td :class="cookie.expired ? 'text-error' : ''">
											{{ cookie.expires ? formatDate(cookie.expires * 1000) : 'Session' }}{{ cookie.expired ? ' (expired)' : '' }}
										</td>
									</tr>
								</tbody>
							</v-table>
						</v-expansion-panel-text>
					</v-expansion-panel>
				</v-expansion-panels>

				<v-file-input
					accept=".txt"
					label="Exported cookies.txt"
					prepend-icon="mdi-file-upload"
					density="compact"
					hide-details
					class="mt-4"
					@update:model-value="readCookieFile"
				/>
				<v-textarea
					v-model="cookieText"
					:error-messages="cookieError"
					label="Or paste the contents here"
					placeholder="# Netscape HTTP Cookie File"
					rows="5"
					class="mt-2 cookie-input"
					autocomplete="off"
					spellcheck="false"
				/>
			</v-card-text>
			<v-card-actions>
				<v-spacer />
				<v-btn
					variant="text"
					@click="cookiesDialog = false"
				>
					Cancel
				</v-btn>
				<v-btn
					:disabled="!cookieText.trim()"
					:loading="isSavingCookies"
					color="primary"
					variant="flat"
					prepend-icon="mdi-content-save-outline"
					@click="saveCookies"
				>
					Save cookies
				</v-btn>
			</v-card-actions>
		</v-card>
	</v-dialog>

	<v-dialog
		:model-value="Boolean(answerLeave)"
		max-width="440"
		@update:model-value="leave(false)"
	>
		<v-card
			title="Leave without saving?"
			text="Your changes to the settings are not saved yet and will be lost."
		>
			<v-card-actions>
				<v-btn
					variant="text"
					@click="leave(false)"
				>
					Stay
				</v-btn>
				<v-btn
					color="error"
					variant="flat"
					@click="leave(true)"
				>
					Leave
				</v-btn>
			</v-card-actions>
		</v-card>
	</v-dialog>

	<v-snackbar
		v-model="snackbar"
		timeout="3000"
	>
		{{ snackbarText }}
		<template #actions>
			<v-btn
				variant="text"
				@click="snackbar = false"
			>
				Close
			</v-btn>
		</template>
	</v-snackbar>
</template>

<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { onBeforeRouteLeave, useRoute } from 'vue-router';
import { useDisplay } from 'vuetify';

import SettingItem from '@/components/SettingItem.vue';
import StarBanner from '@/components/StarBanner.vue';
import emitter from '@/event-bus';
import { clockOptions, dateOptions, formatDate, weekOptions } from '@/formats';
import ky, { API_URL } from '@/ky';
import { savePassword } from '@/password';
import { useSelfUpdate } from '@/selfUpdate';
import { useSettingsSearch } from '@/settingsSearch';
import { state } from '@/socket';
import { GO_BACK_URL, GUIDE_URL } from '@/utils';

const selfUpdate = useSelfUpdate();

const { mdAndUp } = useDisplay();

const sections = [
	{ value: 'playback', title: 'Playback', icon: 'mdi-play-circle', guide: 'getting-started/playback.html', group: 'Videos' },
	{ value: 'youtube-access', title: 'YouTube Access', icon: 'mdi-cookie', guide: 'advanced/cookies.html' },
	{ value: 'local-media', title: 'Local Media', icon: 'mdi-folder', guide: 'getting-started/adding-videos.html#your-own-video-files' },
	{ value: 'obs', title: 'OBS Setup', icon: 'mdi-broadcast', guide: 'obs/player.html', group: 'Streaming' },
	{ value: 'automation', title: 'Stream Automation', icon: 'mdi-robot', guide: 'obs/automation.html' },
	{ value: 'twitch', title: 'Twitch', icon: 'mdi-twitch', guide: 'integrations/twitch.html' },
	{ value: 'youtube', title: 'YouTube Livestream', icon: 'mdi-youtube', guide: 'integrations/youtube.html' },
	{ value: 'stream-info', title: 'Stream Info', icon: 'mdi-text-box-outline', guide: 'integrations/stream-info.html' },
	{ value: 'formats', title: 'Date and Time', icon: 'mdi-calendar-clock', guide: 'getting-started/date-and-time.html', group: 'System' },
	{ value: 'notifications', title: 'Notifications', icon: 'mdi-bell', guide: 'integrations/discord.html' },
	{ value: 'security', title: 'Web Password', icon: 'mdi-lock', guide: 'getting-started/first-start.html#change-the-password' },
	{ value: 'updates', title: 'Updates', icon: 'mdi-update', guide: 'getting-started/updating.html' },
];
const route = useRoute();
const tab = ref(sections.some(section => section.value === route.query.tab) ? route.query.tab : 'playback');

const guide = computed(() => {
	const section = sections.find(({ value }) => value === tab.value);
	return { title: section.title, href: `${GUIDE_URL}${section.guide}` };
});

const search = useSettingsSearch(Object.fromEntries(sections.map(section => [section.value, section.title])));
const matchedTabs = search.matchedSections;
const tabClass = value => ({
	'tab--match': matchedTabs.value.has(value),
	'tab--dimmed': matchedTabs.value.size > 0 && !matchedTabs.value.has(value),
});

const searchStatus = computed(() => {
	if (!search.words.value.length) return '';
	if (!matchedTabs.value.size) return 'No setting found';
	const count = search.matchCount.value;
	const titles = sections.filter(section => matchedTabs.value.has(section.value)).map(section => section.title);
	return `${count} matching ${count === 1 ? 'setting' : 'settings'} in ${titles.join(', ')}`;
});

// Otherwise a tab opened from further down starts in the middle
watch(tab, () => { document.querySelector('.v-main__scroller')?.scrollTo({ top: 0, behavior: 'instant' }); });

// Only while typing, so the other tabs can still be opened during a search
const TAB_ANIMATION = 350;
watch(search.words, async words => {
	// The settings report their matches first
	await nextTick();
	const matched = matchedTabs.value;
	if (!matched.size) return;

	if (!matched.has(tab.value)) {
		tab.value = sections.find(section => matched.has(section.value)).value;
		// Until then the page is as long as the old tab
		await new Promise(resolve => { setTimeout(resolve, TAB_ANIMATION); });
		if (words !== search.words.value) return;
	}
	const item = document.querySelector(`[data-tab="${tab.value}"] .setting-item--match`);
	if (!item) return;
	// Room for the two bars that stay in view. Their texts wrap, so their heights differ.
	const room = bar => document.querySelector(bar).offsetHeight + 8;
	item.style.scrollMargin = `${room('.search-bar')}px 0 ${room('.save-bar')}px`;
	item.scrollIntoView({ block: 'nearest' });
});

const obsURL = new URL('video', `${window.location.origin  }/`).href;

const playerLink = computed(() => {
	const key = settingsData.value.player?.key;
	return key ? `${obsURL}?key=${encodeURIComponent(key)}` : '';
});
// OBS reads the name and the size of a dropped link, then removes them from the address
const playerDragLink = computed(() => {
	const { width, quality } = obsVideo.value;
	return `${playerLink.value}&layer-name=Always%20On%20TV&layer-width=${width}&layer-height=${quality}`;
});

// The address of the button itself has no key, since browsers show it on hover and while dragging
const dragPlayerLink = ({ dataTransfer }) => {
	dataTransfer.setData('text/uri-list', playerDragLink.value);
	dataTransfer.setData('text/plain', playerDragLink.value);
	// Firefox hands links to other programs in this format
	dataTransfer.setData('text/x-moz-url', `${playerDragLink.value}\nAlways On TV`);
};

const hideKey = link => link.replace(/key=.*/, 'key=••••••••');
const showPlayerKey = ref(false);
const showStreamInfoKey = ref(false);
const isChangingLink = ref(false);
const changePlayerLink = async (method, message) => {
	try {
		isChangingLink.value = true;
		settingsData.value.player = await ky('player-link', { method }).json();
		showSnackbar(message);
	} catch (error) {
		showSnackbar(`Error changing the player link: ${error.message}`);
	} finally {
		isChangingLink.value = false;
	}
};
const LINK_WARNING = 'Players that use the current link stop right away, also in OBS.';
const createPlayerLink = () => {
	if (playerLink.value && !window.confirm(`Create a new player link? ${LINK_WARNING}`)) return;
	changePlayerLink('post', 'Player link created.');
};
const deletePlayerLink = () => {
	if (window.confirm(`Delete the player link? ${LINK_WARNING}`)) changePlayerLink('delete', 'Player link deleted.');
};

// navigator.clipboard is undefined on plain http from a non-localhost host
const copyWithoutClipboard = text => {
	const { activeElement } = document;
	const textarea = document.createElement('textarea');
	textarea.value = text;
	textarea.style.position = 'fixed';
	document.body.append(textarea);
	textarea.select();
	const isCopied = document.execCommand('copy');
	textarea.remove();
	activeElement?.focus({ preventScroll: true });
	return isCopied;
};
const copyText = async text => {
	const isCopied = navigator.clipboard
		? await navigator.clipboard.writeText(text).then(() => true, () => copyWithoutClipboard(text))
		: copyWithoutClipboard(text);
	showSnackbar(isCopied ? 'Copied.' : 'Could not copy. Show the whole text, then select and copy it manually.');
};

const settingsData = ref({});
const isLoaded = ref(false);
const isLoading = ref(true);
// The sections of { section: condition } whose condition is true. Before the settings are loaded, nothing can be wrong yet.
const toSet = conditions => new Set(isLoaded.value ? Object.keys(conditions).filter(section => conditions[section]) : []);
const passwordEnabled = ref(true);
const newPassword = ref('');
const updateCheckEnabled = ref(true);
const updateCheckBeta = ref(false);
const showNewPassword = ref(false);

const passwordRequired = computed(() =>
	passwordEnabled.value && !settingsData.value?.password_enabled && !newPassword.value,
);
const showClientID = ref(false);
const showClientSecret = ref(false);
// Name of the service whose login window is open, or false
const isAuthenticating = ref(false);
const useRandomPlaylist = ref(false);
const useEntireRandomPlaylist = ref(false);
const selectedVideoQuality = ref(null);
const prefetchQueueAmount = ref(1);
const youtubePlaybackMode = ref('stream');
const localMediaFallback = ref(false);
const cookiesDialog = ref(false);
const cookieStatus = ref(null);
const cookieText = ref('');
const cookieError = ref('');
const isSavingCookies = ref(false);
const isDeletingCookies = ref(false);
const ytdlp = ref(null);
const isUpdatingYtDlp = ref(false);

const cookieAlert = computed(() => {
	const status = cookieStatus.value;
	if (!status) return null;

	if (status.state === 'missing') {
		return {
			color: 'error', icon: 'mdi-cookie-off',
			text: 'No YouTube cookies. Without them YouTube\'s bot detection ("Sign in to confirm you\'re not a bot") can stop videos from playing, in both playback modes.',
		};
	}
	if (status.rejected) {
		return {
			color: 'error', icon: 'mdi-cookie-alert',
			text: 'YouTube rejected these cookies at its last bot check. Export fresh ones.',
		};
	}
	if (status.state === 'expired') {
		return {
			color: 'warning', icon: 'mdi-cookie-alert',
			text: `Your YouTube login cookies expired${status.expires_at ? ` on ${formatDate(status.expires_at * 1000)}` : ''}. Export fresh ones.`,
		};
	}
	if (status.state === 'logged_out') {
		return {
			color: 'warning', icon: 'mdi-cookie-alert',
			text: 'cookies.txt has YouTube cookies but no login cookies. Log into YouTube before you export them.',
		};
	}
	return {
		color: 'success', icon: 'mdi-cookie-check',
		text: `${status.count} YouTube cookies${status.expires_at ? `, login valid until ${formatDate(status.expires_at * 1000)}` : ''}.`,
	};
});

const fetchCookies = async () => {
	try {
		cookieStatus.value = await ky.get('youtube/cookies').json();
	} catch (error) {
		showSnackbar(`Error loading cookies: ${error.message}`);
	}
};

const fetchYtDlp = async () => {
	try {
		ytdlp.value = await ky.get('youtube/yt-dlp').json();
	} catch (error) {
		showSnackbar(`Error loading yt-dlp info: ${error.message}`);
	}
};

const openCookiesDialog = () => {
	cookieText.value = '';
	cookieError.value = '';
	cookiesDialog.value = true;
};

const readCookieFile = async file => {
	const selected = Array.isArray(file) ? file[0] : file;
	if (selected) cookieText.value = await selected.text();
};

const saveCookies = async () => {
	try {
		isSavingCookies.value = true;
		cookieError.value = '';
		await ky.put('youtube/cookies', { json: { content: cookieText.value } }).json();
		cookieText.value = '';
		cookiesDialog.value = false;
		await fetchCookies();
		emitter.$emit('playback_health_changed');
		showSnackbar('Cookies saved.');
	} catch (error) {
		cookieError.value = error.message;
	} finally {
		isSavingCookies.value = false;
	}
};

const deleteCookies = async () => {
	if (!window.confirm('Delete cookies.txt? You need to export the cookies again to restore it.')) return;

	try {
		isDeletingCookies.value = true;
		await ky.delete('youtube/cookies').json();
		await fetchCookies();
		emitter.$emit('playback_health_changed');
		showSnackbar('cookies.txt deleted.');
	} catch (error) {
		showSnackbar(`Error deleting cookies: ${error.message}`);
	} finally {
		isDeletingCookies.value = false;
	}
};

const updateYtDlp = async () => {
	try {
		isUpdatingYtDlp.value = true;
		ytdlp.value = await ky.post('youtube/yt-dlp/update', { timeout: 6 * 60 * 1000 }).json();
		emitter.$emit('playback_health_changed');
		showSnackbar(`yt-dlp ${ytdlp.value.version} is ready.`);
	} catch (error) {
		showSnackbar(`yt-dlp update failed: ${error.message}`);
	} finally {
		isUpdatingYtDlp.value = false;
	}
};
const twitchEnabled = ref(false);
const youtubeEnabled = ref(false);
const youtubeTitle = ref('');
const youtubeClientID = ref('');
const youtubeClientSecret = ref('');
const showYouTubeClientID = ref(false);
const showYouTubeClientSecret = ref(false);
const streamingTitle = ref('');
const clientID = ref('');
const clientSecret = ref('');
const snackbar = ref(false);
const snackbarText = ref('');

const localBasePaths = ref(['']);
const originalLocalBasePaths = ref([]);

const videoQualityOptions = [
	{ quality: 360, name: '360p', width: 640 },
	{ quality: 480, name: '480p', width: 854 },
	{ quality: 720, name: '720p', width: 1280 },
	{ quality: 1080, name: '1080p', width: 1920 },
	{ quality: 1440, name: '1440p', width: 2560 },
	{ quality: 2160, name: '2160p', width: 3840 },
];

const obsVideo = computed(() => videoQualityOptions.find(q => q.quality === selectedVideoQuality.value) ?? videoQualityOptions[3]);
const obsSize = computed(() => `${obsVideo.value.width}×${obsVideo.value.quality}`);

const restartTips = [
	{
		service: 'YouTube', icon: 'mdi-youtube', color: 'youtube',
		time: '11 hours 55 minutes', text: 'YouTube only saves a recording of streams that are shorter than 12 hours.',
	},
	{
		service: 'Twitch', icon: 'mdi-twitch', color: 'twitch',
		time: '47 hours 55 minutes', text: 'Twitch limits every stream to 48 hours.',
	},
];

// Form copies of the saved sections. The open incident, the last announced version and the key belong to the server.
const obs = ref({});
const notifications = ref({});
const streamInfo = ref({});
const chosenFormats = ref({});

const streamInfoURL = computed(() => new URL(`api/stream-info?key=${settingsData.value.stream_info?.key}`, `${window.location.origin}/`).href);

// The same as in the guide, where a test of the server checks that none is missing
const templateValues = [
	['title', 'Title of the video'],
	['game', 'Its game'],
	['length', 'How long the video is'],
	['elapsed', 'How long it has been playing'],
	['remaining', 'How long it still plays'],
	['ends-at', 'When it ends'],
	['recorded', 'The original date'],
	['published', 'When it was published on YouTube'],
	['on-air-since', 'When it started on your stream'],
	['channel', 'The YouTube channel'],
	['url', 'Link to the video on YouTube'],
	['next-title', 'Title of the next video'],
	['next-game', 'Game of the next video'],
	['next-at', 'When the next video starts'],
	['previous-title', 'Title of the video before'],
	['queue-count', 'Videos in the queue'],
	['queue-length', 'How long the queue is'],
];
const placeholder = name => `{{${name}}}`;
const addTemplateValue = name => {
	const text = streamInfo.value.template ?? '';
	const added = `${text}${!text || text.endsWith(' ') ? '' : ' '}${placeholder(name)}`;
	// As long as the field allows
	if (added.length <= 300) streamInfo.value.template = added;
};

const renewStreamInfoKey = async () => {
	if (!window.confirm('Make a new address? The old one stops working at once, also in your bots and overlays.')) return;

	try {
		const { key } = await ky.post('stream-info/key').json();
		settingsData.value.stream_info.key = key;
		showSnackbar('The address is new. Copy it to your bots and overlays.');
	} catch (error) {
		showSnackbar(error.message);
	}
};

const obsRestartHours = computed({
	get: () => Math.floor((obs.value.restart_minutes ?? 0) / 60),
	set: hours => { obs.value.restart_minutes = (hours ?? 0) * 60 + obsRestartMinutes.value; },
});
const obsRestartMinutes = computed({
	get: () => (obs.value.restart_minutes ?? 0) % 60,
	set: minutes => { obs.value.restart_minutes = obsRestartHours.value * 60 + (minutes ?? 0); },
});

// Cleared number fields are null and keep their saved value
const withSaved = (values, saved) => Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value ?? saved[key]]));
const isChanged = (values, saved) => Object.entries(values).some(([key, value]) => (value ?? saved[key]) !== saved[key]);

const showWebhook = ref(false);
const isTestingWebhook = ref(false);
const isWebhookValid = computed(() =>
	/^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/\d+\/[\w-]+$/.test(notifications.value.discord_webhook_url),
);

const isPingValid = computed(() => /^\d{17,20}$/.test(notifications.value.ping_id));

const notificationTypes = [
	{ key: 'fallback', title: 'Videos stopped playing', text: 'OBS switched to the fallback scene, or back by itself. Needs the scene switch under Stream Automation.' },
	{ key: 'stream', title: 'The stream ended unexpectedly', text: 'Also tells you whether it could be started again. Needs the player to be open in OBS.' },
	{ key: 'youtube', title: 'YouTube problems', text: 'Your cookies have expired, or YouTube blocks playback.' },
	{ key: 'update', title: 'New AlwaysOnTV version', text: 'Needs the update check under Updates.' },
];

const testWebhook = async () => {
	try {
		isTestingWebhook.value = true;
		const { discord_webhook_url, ping_enabled, ping_type, ping_id } = notifications.value;
		await ky.post('settings/test-notification', {
			json: { discord_webhook_url, ...(ping_enabled && { ping: { type: ping_type, id: ping_id } }) },
		}).json();
		showSnackbar('Test message sent.');
	} catch (error) {
		showSnackbar(error.message);
	} finally {
		isTestingWebhook.value = false;
	}
};

// Turned on, but without the value it needs
const incompleteSections = computed(() => toSet({
	automation: (obs.value.restart_enabled && !obs.value.restart_minutes) || (obs.value.fallback_enabled && !obs.value.fallback_scene),
	notifications: notifications.value.discord_enabled && (!isWebhookValid.value || (notifications.value.ping_enabled && !isPingValid.value)),
	security: passwordRequired.value,
}));

const obsAlert = computed(() => {
	const player = state.obs?.player;
	if (!player) {
		return {
			color: 'info', icon: 'mdi-lan-disconnect',
			text: 'No player is open in OBS. Set it up under OBS Setup first.',
		};
	}
	if (player.level < 5) {
		return {
			color: 'warning', icon: 'mdi-lock-alert',
			text: 'The player needs your permission. In OBS, open the properties of the browser source, set "Page permissions" to '
				+ '"Full access to OBS" and leave "Shutdown source when not visible" and "Refresh browser when scene becomes active" unticked.',
		};
	}
	return { color: 'success', icon: 'mdi-check', text: 'The player in OBS is connected and has full access.' };
});

const obsSceneHint = computed(() => {
	const scenes = state.obs?.player?.scenes ?? [];
	const scene = obs.value.fallback_scene;
	return scene && scenes.length && !scenes.includes(scene)
		? 'OBS has no scene with this name'
		: 'Pick a scene or type its exact name';
});

const playbackModeOptions = [
	{ mode: 'stream', name: 'Stream (DASH)' },
	{ mode: 'download', name: 'Download first' },
];

const prefetchOptions = Array.from({ length: 10 }, (v, i) => i + 1);

const twitchCallbackURL = new URL('auth/connect/twitch/callback', new URL(API_URL, window.location.href)).href;
const youtubeCallbackURL = new URL('auth/connect/youtube/callback', new URL(API_URL, window.location.href)).href;

const youtubeCredentialsSaved = computed(() => Boolean(settingsData.value?.youtube?.client_id && settingsData.value?.youtube?.client_secret));

const canAuthenticate = computed(() => !!clientID.value && !!clientSecret.value);

const changedSections = computed(() => {
	const saved = settingsData.value;
	const currentPaths = localBasePaths.value.filter(p => p.trim() !== '');
	const originalPaths = originalLocalBasePaths.value.filter(p => p.trim() !== '');

	return toSet({
		'playback': useRandomPlaylist.value !== saved.use_random_playlist ||
			useEntireRandomPlaylist.value !== saved.use_entire_random_playlist ||
			selectedVideoQuality.value !== saved.max_video_quality ||
			prefetchQueueAmount.value !== saved.prefetch_queue_amount ||
			youtubePlaybackMode.value !== (saved.youtube_playback_mode ?? 'stream') ||
			localMediaFallback.value !== (saved.local_media_fallback ?? false),
		'local-media': JSON.stringify(currentPaths.sort()) !== JSON.stringify(originalPaths.sort()),
		'automation': isChanged(obs.value, saved.obs),
		'twitch': streamingTitle.value !== saved.twitch?.title_replacement ||
			twitchEnabled.value !== saved.twitch?.enabled ||
			clientID.value !== saved.twitch?.client_id ||
			clientSecret.value !== saved.twitch?.client_secret,
		'youtube': youtubeEnabled.value !== (saved.youtube?.enabled ?? false) ||
			youtubeTitle.value !== (saved.youtube?.title_replacement ?? '') ||
			youtubeClientID.value !== (saved.youtube?.client_id ?? '') ||
			youtubeClientSecret.value !== (saved.youtube?.client_secret ?? ''),
		'stream-info': isChanged(streamInfo.value, saved.stream_info),
		'formats': isChanged(chosenFormats.value, saved.formats),
		'notifications': isChanged(notifications.value, saved.notifications),
		'security': passwordEnabled.value !== (saved.password_enabled ?? true) || newPassword.value !== '',
		'updates': updateCheckEnabled.value !== (saved.update_check_enabled ?? true) ||
			updateCheckBeta.value !== (saved.update_check_beta ?? false),
	});
});

// Answers the navigation that waits while the dialog asks about unsaved changes
const answerLeave = ref(null);
const leave = isLeaving => {
	const answer = answerLeave.value;
	answerLeave.value = null;
	answer(isLeaving);
};
onBeforeRouteLeave(() => !changedSections.value.size || new Promise(resolve => { answerLeave.value = resolve; }));

// The browser shows its own question when the tab is closed or reloaded
const warnBeforeUnload = event => { if (changedSections.value.size) event.preventDefault(); };
onMounted(() => window.addEventListener('beforeunload', warnBeforeUnload));
onUnmounted(() => window.removeEventListener('beforeunload', warnBeforeUnload));

const canSave = computed(() => changedSections.value.size > 0 && incompleteSections.value.size === 0);

const channelNameAndLogin = computed(() => {
	const twitch = settingsData.value?.twitch?.data;

	if (!twitch) return 'Not connected';

	return `${twitch.display_name} (${twitch.login})`;
});

const getSettings = async () => {
	try {
		isLoading.value = true;
		settingsData.value = await ky.get('settings').json();
		streamingTitle.value = settingsData.value.twitch?.title_replacement || '';
		twitchEnabled.value = settingsData.value.twitch?.enabled || false;
		clientID.value = settingsData.value.twitch?.client_id || '';
		clientSecret.value = settingsData.value.twitch?.client_secret || '';
		youtubeEnabled.value = settingsData.value.youtube?.enabled ?? false;
		youtubeTitle.value = settingsData.value.youtube?.title_replacement ?? '';
		youtubeClientID.value = settingsData.value.youtube?.client_id ?? '';
		youtubeClientSecret.value = settingsData.value.youtube?.client_secret ?? '';
		useRandomPlaylist.value = settingsData.value.use_random_playlist ?? true;
		useEntireRandomPlaylist.value = settingsData.value.use_entire_random_playlist ?? false;
		selectedVideoQuality.value = videoQualityOptions.find(q => q.quality === settingsData.value.max_video_quality)?.quality || 1080;
		prefetchQueueAmount.value = settingsData.value.prefetch_queue_amount ?? 1;
		youtubePlaybackMode.value = settingsData.value.youtube_playback_mode ?? 'stream';
		localMediaFallback.value = settingsData.value.local_media_fallback ?? false;
		passwordEnabled.value = settingsData.value.password_enabled ?? true;
		updateCheckEnabled.value = settingsData.value.update_check_enabled ?? true;
		updateCheckBeta.value = settingsData.value.update_check_beta ?? false;
		newPassword.value = '';

		obs.value = { ...settingsData.value.obs };
		delete obs.value.incident;
		notifications.value = { ...settingsData.value.notifications };
		delete notifications.value.last_version;
		streamInfo.value = { ...settingsData.value.stream_info };
		delete streamInfo.value.key;
		chosenFormats.value = { ...settingsData.value.formats };

		const loadedPaths = settingsData.value.local_media?.base_paths || [];
		localBasePaths.value = loadedPaths.length > 0 ? [...loadedPaths] : [''];
		originalLocalBasePaths.value = [...loadedPaths];
		isLoaded.value = true;
	} catch (error) {
		showSnackbar(`Error loading settings: ${await error?.response?.text() || error.message}`);
	} finally {
		isLoading.value = false;
	}
};

onMounted(() => {
	getSettings();
	fetchCookies();
	fetchYtDlp();
});

const showSnackbar = text => {
	snackbarText.value = text;
	snackbar.value = true;
};

const addPath = () => {
	localBasePaths.value.push('');
};

const removePath = index => {
	if (localBasePaths.value.length > 1) {
		localBasePaths.value.splice(index, 1);
	} else if (localBasePaths.value.length === 1) {
		localBasePaths.value[0] = '';
	}
};

const openAuth = service => {
	isAuthenticating.value = service;

	const authWindow = window.open(`${API_URL}auth/connect/${service}`, 'authWindow');

	const onMessage = async event => {
		if (event.source !== authWindow || event.origin !== window.location.origin) return;

		window.removeEventListener('message', onMessage);
		authWindow.close();
		isAuthenticating.value = false;

		const { data } = event;
		showSnackbar(data.status === 200 ? data.message : `Error ${data.status}: ${data.message}`);

		if (data.status === 200) await getSettings();
	};

	const checkWindowClosed = setInterval(() => {
		if (!authWindow || authWindow.closed) {
			isAuthenticating.value = false;
			window.removeEventListener('message', onMessage);
			clearInterval(checkWindowClosed);
		}
	}, 100);

	window.addEventListener('message', onMessage);
};

const saveSettings = async () => {
	try {
		isLoading.value = true;

		const pathsToSave = localBasePaths.value.filter(p => p && p.trim() !== '');

		await ky.post('settings', {
			json: {
				title_replacement: streamingTitle.value,
				twitch_enabled: twitchEnabled.value,
				youtube_enabled: youtubeEnabled.value,
				youtube_title_replacement: youtubeTitle.value,
				youtube_client_id: youtubeClientID.value,
				youtube_client_secret: youtubeClientSecret.value,
				client_id: clientID.value,
				client_secret: clientSecret.value,
				use_random_playlist: useRandomPlaylist.value,
				use_entire_random_playlist: useEntireRandomPlaylist.value,
				max_video_quality: selectedVideoQuality.value,
				prefetch_queue_amount: prefetchQueueAmount.value,
				youtube_playback_mode: youtubePlaybackMode.value,
				local_media_fallback: localMediaFallback.value,
				local_base_paths: pathsToSave,
				obs: withSaved(obs.value, settingsData.value.obs),
				notifications: {
					...withSaved(notifications.value, settingsData.value.notifications),
					// The server refuses invalid values, also those left in a field while turned off
					...(!isWebhookValid.value && { discord_webhook_url: '' }),
					...(!isPingValid.value && { ping_id: '' }),
				},
				stream_info: withSaved(streamInfo.value, settingsData.value.stream_info),
				formats: chosenFormats.value,
				password_enabled: passwordEnabled.value,
				update_check_enabled: updateCheckEnabled.value,
				update_check_beta: updateCheckBeta.value,
				...(newPassword.value && { password: newPassword.value }),
			},
		}).json();

		if (newPassword.value) savePassword(newPassword.value);

		await getSettings();
		emitter.$emit('update_settings_changed');
		showSnackbar('Successfully updated settings.');

	} catch (error) {
		showSnackbar(`Error saving settings: ${await error?.response?.text() || error.message}`);
	} finally {
		isLoading.value = false;
	}
};

const toggleCheckbox = changedCheckbox => {
	if (changedCheckbox === 'useRandomPlaylist' && useRandomPlaylist.value) {
		useEntireRandomPlaylist.value = false;
	} else if (changedCheckbox === 'useEntireRandomPlaylist' && useEntireRandomPlaylist.value) {
		useRandomPlaylist.value = false;
	}
};

</script>

<style scoped>
.tab--match {
  color: rgb(var(--v-theme-primary));
  font-weight: bold;
}

.tab--dimmed:not(:hover, :focus-visible) {
  opacity: 0.35;
}

.v-row + .v-row {
  margin-top: 8px;
}

.template-values {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 8px 16px;
  padding: 0;
  list-style: none;
}

.template-values li {
  display: flex;
  align-items: center;
  gap: 8px;
}

.cookie-input :deep(textarea) {
  font-family: monospace;
  font-size: 0.8rem;
}
</style>
