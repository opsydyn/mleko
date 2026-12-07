import * as Data from "effect/Data"
import * as Effect from "effect/Effect"
import type { SchemaError } from "effect/Schema"
import * as Schema from "effect/Schema"
import * as Stream from "effect/Stream"
import * as HttpClient from "effect/http/HttpClient"
import * as HttpClientError from "effect/http/HttpClientError"
import * as HttpClientRequest from "effect/http/HttpClientRequest"
import * as HttpClientResponse from "effect/http/HttpClientResponse"

export type SubsonicSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok" } & { readonly [x: string]: Schema.Json }

export const SubsonicSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "SubsonicSuccessResponse" })

export type SubsonicError = { readonly "code": 0 | 10 | 20 | 30 | 40 | 41 | 42 | 43 | 44 | 50 | 60 | 70, readonly "message"?: string, readonly "helpUrl"?: string } & { readonly [x: string]: Schema.Json }

export const SubsonicError = Schema.StructWithRest(Schema.Struct({ "code": Schema.Literals([0, 10, 20, 30, 40, 41, 42, 43, 44, 50, 60, 70]).annotate({ "description": "The error code.\n* 0: A generic error.\n* 10: Required parameter is missing.\n* 20: Incompatible Subsonic REST protocol version. Client must upgrade.\n* 30: Incompatible Subsonic REST protocol version. Server must upgrade.\n* 40: Wrong username or password.\n* 41: Token authentication not supported for LDAP users.\n* 42: Provided authentication mechanism not supported.\n* 43: Multiple conflicting authentication mechanisms provided.\n* 44: Invalid API key.\n* 50: User is not authorized for the given operation.\n* 60: The trial period for the Subsonic server is over. Please upgrade to Subsonic Premium. Visit subsonic.org for details.\n* 70: The requested data was not found." }), "message": Schema.optionalKey(Schema.String.annotate({ "description": "The optional error message" })), "helpUrl": Schema.optionalKey(Schema.String.annotate({ "description": "A URL (documentation, configuration, etc) which may provide additional context for the error)" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "examples": [{ "code": 42, "message": "Authentication mechanism not supported. Use API keys", "helpUrl": "https://example.org/users/apiKey" }], "identifier": "SubsonicError" })

export type SubsonicFailureResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "failed", readonly "error": SubsonicError } & { readonly [x: string]: Schema.Json }

export const SubsonicFailureResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("failed").annotate({ "description": "The command result. `failed`" }), "error": SubsonicError }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "SubsonicFailureResponse" })

export type SubsonicResponse = { readonly "subsonic-response"?: SubsonicSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const SubsonicResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([SubsonicSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Common answer wrapper.", "identifier": "SubsonicResponse" })

export type GenericMediaType = "music" | "video" | "podcast" | "audiobook"

export const GenericMediaType = Schema.Literals(["music", "video", "podcast", "audiobook"]).annotate({ "description": "The generic type of media [music/podcast/audiobook/video]", "identifier": "GenericMediaType" })

export type MediaType = "song" | "album" | "artist"

export const MediaType = Schema.Literals(["song", "album", "artist"]).annotate({ "description": "Note: If you support `musicBrainzId` you must support this field to ensure clients knows what the ID refers to.", "identifier": "MediaType" })

export type ItemGenre = { readonly "name": string } & { readonly [x: string]: Schema.Json }

export const ItemGenre = Schema.StructWithRest(Schema.Struct({ "name": Schema.String.annotate({ "description": "Genre name" }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A genre returned in list of genres for an item.", "identifier": "ItemGenre" })

export type ArtistID3 = { readonly "id": string, readonly "name": string, readonly "coverArt"?: string, readonly "artistImageUrl"?: string, readonly "albumCount"?: number, readonly "starred"?: string, readonly "musicBrainzId"?: string, readonly "sortName"?: string, readonly "disambiguation"?: string, readonly "roles"?: globalThis.ReadonlyArray<string> } & { readonly [x: string]: Schema.Json }

export const ArtistID3 = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The id of the artist" }), "name": Schema.String.annotate({ "description": "The artist name." }), "coverArt": Schema.optionalKey(Schema.String.annotate({ "description": "A covertArt id." })), "artistImageUrl": Schema.optionalKey(Schema.String.annotate({ "description": "An url to an external image source." })), "albumCount": Schema.optionalKey(Schema.Number.annotate({ "description": "Artist album count." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "starred": Schema.optionalKey(Schema.String.annotate({ "description": "Date the artist was starred. [ISO 8601]", "format": "date-time" })), "musicBrainzId": Schema.optionalKey(Schema.String.annotate({ "description": "The artist MusicBrainzID." })), "sortName": Schema.optionalKey(Schema.String.annotate({ "description": "The artist sort name." })), "disambiguation": Schema.optionalKey(Schema.String.annotate({ "description": "A short human-readable comment, meant to be shown to users to distinguish between artists with the same name (e.g. 'French electronic duo')." })), "roles": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "The list of all roles this artist has in the library." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "An artist from ID3 tags.", "identifier": "ArtistID3" })

export type Contributor = { readonly "role": string, readonly "subRole"?: string, readonly "artist": ArtistID3 } & { readonly [x: string]: Schema.Json }

export const Contributor = Schema.StructWithRest(Schema.Struct({ "role": Schema.String.annotate({ "description": "The contributor role." }), "subRole": Schema.optionalKey(Schema.String.annotate({ "description": "The subRole for roles that may require it. Ex: The instrument for the performer role (TMCL/performer tags). Note: For consistency between different tag formats, the TIPL sub roles should be directly exposed in the role field." })), "artist": ArtistID3 }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A contributor artist for a song or an album", "identifier": "Contributor" })

export type ReplayGain = { readonly "trackGain"?: number, readonly "albumGain"?: number, readonly "trackPeak"?: number, readonly "albumPeak"?: number, readonly "baseGain"?: number, readonly "fallbackGain"?: number } & { readonly [x: string]: Schema.Json }

export const ReplayGain = Schema.StructWithRest(Schema.Struct({ "trackGain": Schema.optionalKey(Schema.Number.annotate({ "description": "The track replay gain value. (In Db)" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "albumGain": Schema.optionalKey(Schema.Number.annotate({ "description": "The album replay gain value. (In Db)" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "trackPeak": Schema.optionalKey(Schema.Number.annotate({ "description": "The track peak value. (Must be positive)" }).check(Schema.isFinite().annotate({ "expected": "a finite number" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "albumPeak": Schema.optionalKey(Schema.Number.annotate({ "description": "The album peak value. (Must be positive)" }).check(Schema.isFinite().annotate({ "expected": "a finite number" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "baseGain": Schema.optionalKey(Schema.Number.annotate({ "description": "The base gain value. (In Db) (Ogg Opus Output Gain for example)" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "fallbackGain": Schema.optionalKey(Schema.Number.annotate({ "description": "An optional fallback gain that clients should apply when the corresponding gain value is missing. (Can be computed from the tracks or exposed as an user setting.)" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "The replay gain data of a song. Note: If the data is not present the field must be ommited in the answer. (But the replayGain field on Child must always be present)", "identifier": "ReplayGain" })

export type ExplicitStatus = "clean" | "explicit" | ""

export const ExplicitStatus = Schema.Literals(["clean", "explicit", ""]).annotate({ "description": "Returns “explicit”, “clean” or “”. (For songs extracted from tags “ITUNESADVISORY”: 1 = explicit, 2 = clean, MP4 “rtng”: 1 or 4 = explicit, 2 = clean. See `albumID3` for albums)", "identifier": "ExplicitStatus" })

export type Child = { readonly "id": string, readonly "parent"?: string, readonly "isDir": boolean, readonly "title": string, readonly "album"?: string, readonly "artist"?: string, readonly "track"?: number, readonly "year"?: number, readonly "genre"?: string, readonly "coverArt"?: string, readonly "size"?: number, readonly "contentType"?: string, readonly "suffix"?: string, readonly "transcodedContentType"?: string, readonly "transcodedSuffix"?: string, readonly "duration"?: number, readonly "bitRate"?: number, readonly "bitDepth"?: number, readonly "samplingRate"?: number, readonly "channelCount"?: number, readonly "path"?: string, readonly "isVideo"?: boolean, readonly "userRating"?: number, readonly "averageRating"?: number, readonly "playCount"?: number, readonly "discNumber"?: number, readonly "created"?: string, readonly "starred"?: string, readonly "albumId"?: string, readonly "artistId"?: string, readonly "type"?: GenericMediaType, readonly "mediaType"?: MediaType, readonly "bookmarkPosition"?: number, readonly "originalWidth"?: number, readonly "originalHeight"?: number, readonly "played"?: string, readonly "bpm"?: number, readonly "comment"?: string, readonly "sortName"?: string, readonly "musicBrainzId"?: string, readonly "isrc"?: globalThis.ReadonlyArray<string>, readonly "genres"?: globalThis.ReadonlyArray<ItemGenre>, readonly "artists"?: globalThis.ReadonlyArray<ArtistID3>, readonly "displayArtist"?: string, readonly "albumArtists"?: globalThis.ReadonlyArray<ArtistID3>, readonly "displayAlbumArtist"?: string, readonly "contributors"?: globalThis.ReadonlyArray<Contributor>, readonly "displayComposer"?: string, readonly "moods"?: globalThis.ReadonlyArray<string>, readonly "replayGain"?: ReplayGain, readonly "explicitStatus"?: ExplicitStatus, readonly "works"?: globalThis.ReadonlyArray<{ readonly "name": string, readonly "musicBrainzId"?: string } & { readonly [x: string]: Schema.Json }>, readonly "movements"?: globalThis.ReadonlyArray<{ readonly "name": string, readonly "number"?: number, readonly "count"?: number } & { readonly [x: string]: Schema.Json }>, readonly "groupings"?: globalThis.ReadonlyArray<string> } & { readonly [x: string]: Schema.Json }

export const Child = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The id of the media." }), "parent": Schema.optionalKey(Schema.String.annotate({ "description": "The id of the parent (folder/album)" })), "isDir": Schema.Boolean.annotate({ "description": "The media is a directory" }), "title": Schema.String.annotate({ "description": "The media name." }), "album": Schema.optionalKey(Schema.String.annotate({ "description": "The album name." })), "artist": Schema.optionalKey(Schema.String.annotate({ "description": "The artist name." })), "track": Schema.optionalKey(Schema.Number.annotate({ "description": "The track number." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "year": Schema.optionalKey(Schema.Number.annotate({ "description": "The media year." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "genre": Schema.optionalKey(Schema.String.annotate({ "description": "The media genre" })), "coverArt": Schema.optionalKey(Schema.String.annotate({ "description": "The coverArt id." })), "size": Schema.optionalKey(Schema.Number.annotate({ "description": "A file size of the media." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "contentType": Schema.optionalKey(Schema.String.annotate({ "description": "The mimeType of the media." })), "suffix": Schema.optionalKey(Schema.String.annotate({ "description": "The file suffix of the media." })), "transcodedContentType": Schema.optionalKey(Schema.String.annotate({ "description": "The transcoded mediaType if transcoding should happen." })), "transcodedSuffix": Schema.optionalKey(Schema.String.annotate({ "description": "The file suffix of the transcoded media." })), "duration": Schema.optionalKey(Schema.Number.annotate({ "description": "The duration of the media in seconds." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "bitRate": Schema.optionalKey(Schema.Number.annotate({ "description": "The bitrate of the media." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "bitDepth": Schema.optionalKey(Schema.Number.annotate({ "description": "The bit depth of the media." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "samplingRate": Schema.optionalKey(Schema.Number.annotate({ "description": "The sampling rate of the media." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "channelCount": Schema.optionalKey(Schema.Number.annotate({ "description": "The number of channels of the media." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "path": Schema.optionalKey(Schema.String.annotate({ "description": "The full path of the media." })), "isVideo": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Media is a video" })), "userRating": Schema.optionalKey(Schema.Number.annotate({ "description": "The user rating of the media [1-5]" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(5).annotate({ "expected": "a value less than or equal to 5" }))), "averageRating": Schema.optionalKey(Schema.Number.annotate({ "description": "The average rating of the media [1.0-5.0]" }).check(Schema.isFinite().annotate({ "expected": "a finite number" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(5).annotate({ "expected": "a value less than or equal to 5" }))), "playCount": Schema.optionalKey(Schema.Number.annotate({ "description": "The play count." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "discNumber": Schema.optionalKey(Schema.Number.annotate({ "description": "The disc number." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "created": Schema.optionalKey(Schema.String.annotate({ "description": "Date the media was created. [ISO 8601]", "format": "date-time" })), "starred": Schema.optionalKey(Schema.String.annotate({ "description": "Date the media was starred. [ISO 8601]", "format": "date-time" })), "albumId": Schema.optionalKey(Schema.String.annotate({ "description": "The corresponding album id" })), "artistId": Schema.optionalKey(Schema.String.annotate({ "description": "The corresponding artist id" })), "type": Schema.optionalKey(GenericMediaType), "mediaType": Schema.optionalKey(MediaType), "bookmarkPosition": Schema.optionalKey(Schema.Number.annotate({ "description": "The bookmark position in seconds" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "originalWidth": Schema.optionalKey(Schema.Number.annotate({ "description": "The video original Width" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "originalHeight": Schema.optionalKey(Schema.Number.annotate({ "description": "The video original Height" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "played": Schema.optionalKey(Schema.String.annotate({ "description": "Date the album was last played. [ISO 8601]", "format": "date-time" })), "bpm": Schema.optionalKey(Schema.Number.annotate({ "description": "The BPM of the song." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "comment": Schema.optionalKey(Schema.String.annotate({ "description": "The comment tag of the song." })), "sortName": Schema.optionalKey(Schema.String.annotate({ "description": "The song sort name." })), "musicBrainzId": Schema.optionalKey(Schema.String.annotate({ "description": "The track MusicBrainzID." })), "isrc": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "The track ISRC(s).", "examples": [["USSM18300073", "DELV42300297"]] })), "genres": Schema.optionalKey(Schema.Array(ItemGenre).annotate({ "description": "The list of all genres of the song." })), "artists": Schema.optionalKey(Schema.Array(ArtistID3).annotate({ "description": "The list of all song artists of the song. (Note: Only the required `ArtistID3` fields should be returned by default)" })), "displayArtist": Schema.optionalKey(Schema.String.annotate({ "description": "The single value display artist." })), "albumArtists": Schema.optionalKey(Schema.Array(ArtistID3).annotate({ "description": "The list of all album artists of the song. (Note: Only the required `ArtistID3` fields should be returned by default)" })), "displayAlbumArtist": Schema.optionalKey(Schema.String.annotate({ "description": "The single value display album artist." })), "contributors": Schema.optionalKey(Schema.Array(Contributor).annotate({ "description": "The list of all contributor artists of the song." })), "displayComposer": Schema.optionalKey(Schema.String.annotate({ "description": "The single value display composer." })), "moods": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "The list of all moods of the song." })), "replayGain": Schema.optionalKey(Schema.suspend((): Schema.Codec<ReplayGain> => ReplayGain).annotate({ "description": "The replay gain data of the song." })), "explicitStatus": Schema.optionalKey(ExplicitStatus), "works": Schema.optionalKey(Schema.Array(Schema.StructWithRest(Schema.Struct({ "name": Schema.String.annotate({ "description": "The work name." }), "musicBrainzId": Schema.optionalKey(Schema.String.annotate({ "description": "The MusicBrainz Work ID." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A work associated with a song." })).annotate({ "description": "The list of works associated with the song." })), "movements": Schema.optionalKey(Schema.Array(Schema.StructWithRest(Schema.Struct({ "name": Schema.String.annotate({ "description": "The movement name." }), "number": Schema.optionalKey(Schema.Number.annotate({ "description": "The movement number." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "count": Schema.optionalKey(Schema.Number.annotate({ "description": "The total number of movements." }).check(Schema.isInt().annotate({ "expected": "an integer" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A movement associated with a song." })).annotate({ "description": "The list of movements associated with the song." })), "groupings": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "The list of groupings associated with the song." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A media.", "identifier": "Child" })

export type PlaylistWithSongs = { readonly "id": string, readonly "name": string, readonly "comment"?: string, readonly "owner"?: string, readonly "public"?: boolean, readonly "songCount": number, readonly "duration": number, readonly "created": string, readonly "changed": string, readonly "coverArt"?: string, readonly "allowedUser"?: globalThis.ReadonlyArray<string>, readonly "readonly"?: boolean, readonly "validUntil"?: string, readonly "entry"?: globalThis.ReadonlyArray<Child> } & { readonly [x: string]: Schema.Json }

export const PlaylistWithSongs = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "Id of the playlist" }), "name": Schema.String.annotate({ "description": "Name of the playlist" }), "comment": Schema.optionalKey(Schema.String.annotate({ "description": "A comment" })), "owner": Schema.optionalKey(Schema.String.annotate({ "description": "Owner of the playlist" })), "public": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Is the playlist public" })), "songCount": Schema.Number.annotate({ "description": "number of songs" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "duration": Schema.Number.annotate({ "description": "Playlist duration in seconds" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "created": Schema.String.annotate({ "description": "Creation date [ISO 8601]", "format": "date-time" }), "changed": Schema.String.annotate({ "description": "Last changed date [ISO 8601]", "format": "date-time" }), "coverArt": Schema.optionalKey(Schema.String.annotate({ "description": "A cover Art Id" })), "allowedUser": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "A list of allowed usernames" })), "readonly": Schema.optionalKey(Schema.Boolean.annotate({ "description": "[OS] If true the playlist cannot be edited by the current user" })), "validUntil": Schema.optionalKey(Schema.String.annotate({ "description": "[OS] Date the playlist contents are considered valid until [ISO 8601]. Empty or absent means no caching guarantee.", "format": "date-time" })), "entry": Schema.optionalKey(Schema.Array(Child).annotate({ "description": "The list of songs" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Playlist.", "identifier": "PlaylistWithSongs" })

export type CreatePlaylistSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "playlist": PlaylistWithSongs } & { readonly [x: string]: Schema.Json }

export const CreatePlaylistSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "playlist": PlaylistWithSongs }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "CreatePlaylistSuccessResponse" })

export type CreatePlaylistResponse = { readonly "subsonic-response"?: CreatePlaylistSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const CreatePlaylistResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([CreatePlaylistSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested playlist element on success.", "identifier": "CreatePlaylistResponse" })

export type Share = { readonly "id": string, readonly "url": string, readonly "description"?: string, readonly "username": string, readonly "created": string, readonly "expires"?: string, readonly "lastVisited"?: string, readonly "visitCount": number, readonly "entry"?: globalThis.ReadonlyArray<Child> } & { readonly [x: string]: Schema.Json }

export const Share = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The share Id" }), "url": Schema.String.annotate({ "description": "The share url" }), "description": Schema.optionalKey(Schema.String.annotate({ "description": "A description" })), "username": Schema.String.annotate({ "description": "The username" }), "created": Schema.String.annotate({ "description": "Creation date [ISO 8601]", "format": "date-time" }), "expires": Schema.optionalKey(Schema.String.annotate({ "description": "Share expiration [ISO 8601]", "format": "date-time" })), "lastVisited": Schema.optionalKey(Schema.String.annotate({ "description": "Last visit [ISO 8601]", "format": "date-time" })), "visitCount": Schema.Number.annotate({ "description": "Visit count" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "entry": Schema.optionalKey(Schema.Array(Child).annotate({ "description": "A list of share" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Share.", "identifier": "Share" })

export type Shares = { readonly "share"?: globalThis.ReadonlyArray<Share> } & { readonly [x: string]: Schema.Json }

export const Shares = Schema.StructWithRest(Schema.Struct({ "share": Schema.optionalKey(Schema.Array(Share).annotate({ "description": "A list of share" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Shares.", "identifier": "Shares" })

export type CreateSharesSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "shares": Shares } & { readonly [x: string]: Schema.Json }

export const CreateSharesSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "shares": Shares }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "CreateSharesSuccessResponse" })

export type CreateSharesResponse = { readonly "subsonic-response"?: CreateSharesSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const CreateSharesResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([CreateSharesSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested shares element on success. Which in turns contains a single share element for the newly created share", "identifier": "CreateSharesResponse" })

export type SonicMatch = { readonly "entry": Child, readonly "similarity": number } & { readonly [x: string]: Schema.Json }

export const SonicMatch = Schema.StructWithRest(Schema.Struct({ "entry": Child, "similarity": Schema.Number.annotate({ "description": "The normalized similarity score (1.0 = same exact song, 0.0 = most different). For getSonicSimilarTracks, relative to the query song. For findSonicPath, relative to the starting song. Returns -1 when similarity is not supported by the server." }).check(Schema.isFinite().annotate({ "expected": "a finite number" })).check(Schema.isGreaterThanOrEqualTo(-1).annotate({ "expected": "a value greater than or equal to -1" })).check(Schema.isLessThanOrEqualTo(1).annotate({ "expected": "a value less than or equal to 1" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A sonic match entry, containing a Child entry object and a normalized similarity score.", "identifier": "SonicMatch" })

export type FindSonicPathSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "sonicMatch": globalThis.ReadonlyArray<SonicMatch> } & { readonly [x: string]: Schema.Json }

export const FindSonicPathSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "sonicMatch": Schema.Array(SonicMatch).annotate({ "description": "An ordered list of songs with similarity values." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "FindSonicPathSuccessResponse" })

export type FindSonicPathResponse = { readonly "subsonic-response"?: FindSonicPathSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const FindSonicPathResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([FindSonicPathSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a direct `sonicMatch` array on success.", "identifier": "FindSonicPathResponse" })

export type RecordLabel = { readonly "name": string } & { readonly [x: string]: Schema.Json }

export const RecordLabel = Schema.StructWithRest(Schema.Struct({ "name": Schema.String }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A record label for an album.", "identifier": "RecordLabel" })

export type ItemDate = { readonly "year"?: number, readonly "month"?: number, readonly "day"?: number } & { readonly [x: string]: Schema.Json }

export const ItemDate = Schema.StructWithRest(Schema.Struct({ "year": Schema.optionalKey(Schema.Number.annotate({ "description": "The year" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "month": Schema.optionalKey(Schema.Number.annotate({ "description": "The month (1-12)" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" })).check(Schema.isLessThanOrEqualTo(12).annotate({ "expected": "a value less than or equal to 12" }))), "day": Schema.optionalKey(Schema.Number.annotate({ "description": "The day (1-31)" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" })).check(Schema.isLessThanOrEqualTo(31).annotate({ "expected": "a value less than or equal to 31" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A date for a media item that may be just a year, or year-month, or full date.", "identifier": "ItemDate" })

export type DiscTitle = { readonly "disc": number, readonly "title": string, readonly "coverArt"?: string } & { readonly [x: string]: Schema.Json }

export const DiscTitle = Schema.StructWithRest(Schema.Struct({ "disc": Schema.Number.annotate({ "description": "The disc number." }).check(Schema.isInt().annotate({ "expected": "an integer" })), "title": Schema.String.annotate({ "description": "The name of the disc." }), "coverArt": Schema.optionalKey(Schema.String.annotate({ "description": "The cover art ID of the disc." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A disc title for an album with an optional cover art", "identifier": "DiscTitle" })

export type AlbumID3WithSongs = { readonly "id": string, readonly "name": string, readonly "version"?: string, readonly "artist"?: string, readonly "artistId"?: string, readonly "coverArt"?: string, readonly "songCount": number, readonly "duration": number, readonly "playCount"?: number, readonly "created": string, readonly "starred"?: string, readonly "year"?: number, readonly "genre"?: string, readonly "played"?: string, readonly "userRating"?: number, readonly "recordLabels"?: globalThis.ReadonlyArray<RecordLabel>, readonly "musicBrainzId"?: string, readonly "genres"?: globalThis.ReadonlyArray<ItemGenre>, readonly "artists"?: globalThis.ReadonlyArray<ArtistID3>, readonly "displayArtist"?: string, readonly "releaseTypes"?: globalThis.ReadonlyArray<string>, readonly "moods"?: globalThis.ReadonlyArray<string>, readonly "sortName"?: string, readonly "originalReleaseDate"?: ItemDate, readonly "releaseDate"?: ItemDate, readonly "isCompilation"?: boolean, readonly "explicitStatus"?: ExplicitStatus, readonly "discTitles"?: globalThis.ReadonlyArray<DiscTitle>, readonly "song": globalThis.ReadonlyArray<Child> } & { readonly [x: string]: Schema.Json }

export const AlbumID3WithSongs = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The id of the album" }), "name": Schema.String.annotate({ "description": "The album name." }), "version": Schema.optionalKey(Schema.String.annotate({ "description": "The album version name (Remastered, Anniversary Box Set, …)." })), "artist": Schema.optionalKey(Schema.String.annotate({ "description": "Artist name." })), "artistId": Schema.optionalKey(Schema.String.annotate({ "description": "The id of the artist" })), "coverArt": Schema.optionalKey(Schema.String.annotate({ "description": "A covertArt id." })), "songCount": Schema.Number.annotate({ "description": "Number of songs" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "duration": Schema.Number.annotate({ "description": "Total duration of the album in seconds" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "playCount": Schema.optionalKey(Schema.Number.annotate({ "description": "Number of play of the album" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "created": Schema.String.annotate({ "description": "Date the album was added. [ISO 8601]", "format": "date-time" }), "starred": Schema.optionalKey(Schema.String.annotate({ "description": "Date the album was added. [ISO 8601]", "format": "date-time" })), "year": Schema.optionalKey(Schema.Number.annotate({ "description": "The album year" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "genre": Schema.optionalKey(Schema.String.annotate({ "description": "The album genre" })), "played": Schema.optionalKey(Schema.String.annotate({ "description": "Date the album was last played. [ISO 8601]", "format": "date-time" })), "userRating": Schema.optionalKey(Schema.Number.annotate({ "description": "The user rating of the album. [1-5]" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(5).annotate({ "expected": "a value less than or equal to 5" }))), "recordLabels": Schema.optionalKey(Schema.Array(RecordLabel).annotate({ "description": "The labels producing the album." })), "musicBrainzId": Schema.optionalKey(Schema.String.annotate({ "description": "The album MusicBrainzID." })), "genres": Schema.optionalKey(Schema.Array(ItemGenre).annotate({ "description": "The list of all genres of the album." })), "artists": Schema.optionalKey(Schema.Array(ArtistID3).annotate({ "description": "The list of all album artists of the album." })), "displayArtist": Schema.optionalKey(Schema.String.annotate({ "description": "The single value display artist." })), "releaseTypes": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "The types of this album release. (Album, Compilation, EP, Remix, …)." })), "moods": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "The list of all moods of the album." })), "sortName": Schema.optionalKey(Schema.String.annotate({ "description": "The album sort name." })), "originalReleaseDate": Schema.optionalKey(Schema.suspend((): Schema.Codec<ItemDate> => ItemDate).annotate({ "description": "Date the album was originally released." })), "releaseDate": Schema.optionalKey(Schema.suspend((): Schema.Codec<ItemDate> => ItemDate).annotate({ "description": "Date the specific edition of the album was released. Note: for files using ID3 tags, releaseDate should generally be read from the TDRL tag. Servers that use a different source for this field should document the behavior." })), "isCompilation": Schema.optionalKey(Schema.Boolean.annotate({ "description": "True if the album is a compilation." })), "explicitStatus": Schema.optionalKey(ExplicitStatus), "discTitles": Schema.optionalKey(Schema.Array(DiscTitle).annotate({ "description": "The list of all disc titles of the album." })), "song": Schema.Array(Child).annotate({ "description": "The list of songs" }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Album with songs.", "identifier": "AlbumID3WithSongs" })

export type GetAlbumSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "album": AlbumID3WithSongs } & { readonly [x: string]: Schema.Json }

export const GetAlbumSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "album": AlbumID3WithSongs }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetAlbumSuccessResponse" })

export type GetAlbumResponse = { readonly "subsonic-response"?: GetAlbumSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetAlbumResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetAlbumSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested album element on success.", "identifier": "GetAlbumResponse" })

export type AlbumInfo = { readonly "notes"?: string, readonly "musicBrainzId"?: string, readonly "lastFmUrl"?: string, readonly "smallImageUrl"?: string, readonly "mediumImageUrl"?: string, readonly "largeImageUrl"?: string } & { readonly [x: string]: Schema.Json }

export const AlbumInfo = Schema.StructWithRest(Schema.Struct({ "notes": Schema.optionalKey(Schema.String.annotate({ "description": "Album notes" })), "musicBrainzId": Schema.optionalKey(Schema.String.annotate({ "description": "Album musicBrainzId" })), "lastFmUrl": Schema.optionalKey(Schema.String.annotate({ "description": "Album lastFmUrl" })), "smallImageUrl": Schema.optionalKey(Schema.String.annotate({ "description": "Album smallImageUrl" })), "mediumImageUrl": Schema.optionalKey(Schema.String.annotate({ "description": "Album mediumImageUrl" })), "largeImageUrl": Schema.optionalKey(Schema.String.annotate({ "description": "Album largeImageUrl" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Album info.", "identifier": "AlbumInfo" })

export type GetAlbumInfoSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "albumInfo": AlbumInfo } & { readonly [x: string]: Schema.Json }

export const GetAlbumInfoSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "albumInfo": AlbumInfo }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetAlbumInfoSuccessResponse" })

export type GetAlbumInfoResponse = { readonly "subsonic-response"?: GetAlbumInfoSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetAlbumInfoResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetAlbumInfoSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested albumInfo element on success.", "identifier": "GetAlbumInfoResponse" })

export type AlbumListType = "random" | "newest" | "highest" | "frequent" | "recent" | "alphabeticalByName" | "alphabeticalByArtist" | "starred" | "byYear" | "byGenre"

export const AlbumListType = Schema.Literals(["random", "newest", "highest", "frequent", "recent", "alphabeticalByName", "alphabeticalByArtist", "starred", "byYear", "byGenre"]).annotate({ "description": "The list type. Must be one of the following: random, newest, highest, frequent, recent. Since 1.8.0 you can also use alphabeticalByName or alphabeticalByArtist to page through all albums alphabetically, and starred to retrieve starred albums. Since 1.10.1 you can use byYear and byGenre to list albums in a given year range or genre.", "identifier": "AlbumListType" })

export type AlbumList = { readonly "album"?: globalThis.ReadonlyArray<Child> } & { readonly [x: string]: Schema.Json }

export const AlbumList = Schema.StructWithRest(Schema.Struct({ "album": Schema.optionalKey(Schema.Array(Child).annotate({ "description": "Artist albums" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Album list.", "identifier": "AlbumList" })

export type GetAlbumListSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "albumList": AlbumList } & { readonly [x: string]: Schema.Json }

export const GetAlbumListSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "albumList": AlbumList }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetAlbumListSuccessResponse" })

export type GetAlbumListResponse = { readonly "subsonic-response"?: GetAlbumListSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetAlbumListResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetAlbumListSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested albumList element on success.", "identifier": "GetAlbumListResponse" })

export type AlbumID3 = { readonly "id": string, readonly "name": string, readonly "version"?: string, readonly "artist"?: string, readonly "artistId"?: string, readonly "coverArt"?: string, readonly "songCount": number, readonly "duration": number, readonly "playCount"?: number, readonly "created": string, readonly "starred"?: string, readonly "year"?: number, readonly "genre"?: string, readonly "played"?: string, readonly "userRating"?: number, readonly "recordLabels"?: globalThis.ReadonlyArray<RecordLabel>, readonly "musicBrainzId"?: string, readonly "genres"?: globalThis.ReadonlyArray<ItemGenre>, readonly "artists"?: globalThis.ReadonlyArray<ArtistID3>, readonly "displayArtist"?: string, readonly "releaseTypes"?: globalThis.ReadonlyArray<string>, readonly "moods"?: globalThis.ReadonlyArray<string>, readonly "sortName"?: string, readonly "originalReleaseDate"?: ItemDate, readonly "releaseDate"?: ItemDate, readonly "isCompilation"?: boolean, readonly "explicitStatus"?: ExplicitStatus, readonly "discTitles"?: globalThis.ReadonlyArray<DiscTitle>, readonly "song"?: globalThis.ReadonlyArray<Child> } & { readonly [x: string]: Schema.Json }

export const AlbumID3 = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The id of the album" }), "name": Schema.String.annotate({ "description": "The album name." }), "version": Schema.optionalKey(Schema.String.annotate({ "description": "The album version name (Remastered, Anniversary Box Set, …)." })), "artist": Schema.optionalKey(Schema.String.annotate({ "description": "Artist name." })), "artistId": Schema.optionalKey(Schema.String.annotate({ "description": "The id of the artist" })), "coverArt": Schema.optionalKey(Schema.String.annotate({ "description": "A covertArt id." })), "songCount": Schema.Number.annotate({ "description": "Number of songs" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "duration": Schema.Number.annotate({ "description": "Total duration of the album in seconds" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "playCount": Schema.optionalKey(Schema.Number.annotate({ "description": "Number of play of the album" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "created": Schema.String.annotate({ "description": "Date the album was added. [ISO 8601]", "format": "date-time" }), "starred": Schema.optionalKey(Schema.String.annotate({ "description": "Date the album was added. [ISO 8601]", "format": "date-time" })), "year": Schema.optionalKey(Schema.Number.annotate({ "description": "The album year" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "genre": Schema.optionalKey(Schema.String.annotate({ "description": "The album genre" })), "played": Schema.optionalKey(Schema.String.annotate({ "description": "Date the album was last played. [ISO 8601]", "format": "date-time" })), "userRating": Schema.optionalKey(Schema.Number.annotate({ "description": "The user rating of the album. [1-5]" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(5).annotate({ "expected": "a value less than or equal to 5" }))), "recordLabels": Schema.optionalKey(Schema.Array(RecordLabel).annotate({ "description": "The labels producing the album." })), "musicBrainzId": Schema.optionalKey(Schema.String.annotate({ "description": "The album MusicBrainzID." })), "genres": Schema.optionalKey(Schema.Array(ItemGenre).annotate({ "description": "The list of all genres of the album." })), "artists": Schema.optionalKey(Schema.Array(ArtistID3).annotate({ "description": "The list of all album artists of the album." })), "displayArtist": Schema.optionalKey(Schema.String.annotate({ "description": "The single value display artist." })), "releaseTypes": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "The types of this album release. (Album, Compilation, EP, Remix, …)." })), "moods": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "The list of all moods of the album." })), "sortName": Schema.optionalKey(Schema.String.annotate({ "description": "The album sort name." })), "originalReleaseDate": Schema.optionalKey(Schema.suspend((): Schema.Codec<ItemDate> => ItemDate).annotate({ "description": "Date the album was originally released." })), "releaseDate": Schema.optionalKey(Schema.suspend((): Schema.Codec<ItemDate> => ItemDate).annotate({ "description": "Date the specific edition of the album was released. Note: for files using ID3 tags, releaseDate should generally be read from the TDRL tag. Servers that use a different source for this field should document the behavior." })), "isCompilation": Schema.optionalKey(Schema.Boolean.annotate({ "description": "True if the album is a compilation." })), "explicitStatus": Schema.optionalKey(ExplicitStatus), "discTitles": Schema.optionalKey(Schema.Array(DiscTitle).annotate({ "description": "The list of all disc titles of the album." })), "song": Schema.optionalKey(Schema.Array(Child).annotate({ "description": "The list of songs" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Album with songs.", "identifier": "AlbumID3" })

export type AlbumList2 = { readonly "album"?: globalThis.ReadonlyArray<AlbumID3> } & { readonly [x: string]: Schema.Json }

export const AlbumList2 = Schema.StructWithRest(Schema.Struct({ "album": Schema.optionalKey(Schema.Array(AlbumID3).annotate({ "description": "Artist albums" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "AlbumList2" })

export type GetAlbumList2SuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "albumList2": AlbumList2 } & { readonly [x: string]: Schema.Json }

export const GetAlbumList2SuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "albumList2": AlbumList2 }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetAlbumList2SuccessResponse" })

export type GetAlbumList2Response = { readonly "subsonic-response"?: GetAlbumList2SuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetAlbumList2Response = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetAlbumList2SuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested albumList2 element on success.", "identifier": "GetAlbumList2Response" })

export type ArtistWithAlbumsID3 = { readonly "id": string, readonly "name": string, readonly "coverArt"?: string, readonly "artistImageUrl"?: string, readonly "albumCount"?: number, readonly "starred"?: string, readonly "musicBrainzId"?: string, readonly "sortName"?: string, readonly "disambiguation"?: string, readonly "roles"?: globalThis.ReadonlyArray<string>, readonly "album": globalThis.ReadonlyArray<AlbumID3> } & { readonly [x: string]: Schema.Json }

export const ArtistWithAlbumsID3 = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The id of the artist" }), "name": Schema.String.annotate({ "description": "The artist name." }), "coverArt": Schema.optionalKey(Schema.String.annotate({ "description": "A covertArt id." })), "artistImageUrl": Schema.optionalKey(Schema.String.annotate({ "description": "An url to an external image source." })), "albumCount": Schema.optionalKey(Schema.Number.annotate({ "description": "Artist album count." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "starred": Schema.optionalKey(Schema.String.annotate({ "description": "Date the artist was starred. [ISO 8601]", "format": "date-time" })), "musicBrainzId": Schema.optionalKey(Schema.String.annotate({ "description": "The artist MusicBrainzID." })), "sortName": Schema.optionalKey(Schema.String.annotate({ "description": "The artist sort name." })), "disambiguation": Schema.optionalKey(Schema.String.annotate({ "description": "A short human-readable comment, meant to be shown to users to distinguish between artists with the same name (e.g. 'French electronic duo')." })), "roles": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "The list of all roles this artist has in the library." })), "album": Schema.Array(AlbumID3).annotate({ "description": "Artist albums" }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "An artist from ID3 tags.", "identifier": "ArtistWithAlbumsID3" })

export type GetArtistSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "artist": ArtistWithAlbumsID3 } & { readonly [x: string]: Schema.Json }

export const GetArtistSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "artist": ArtistWithAlbumsID3 }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetArtistSuccessResponse" })

export type GetArtistResponse = { readonly "subsonic-response"?: GetArtistSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetArtistResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetArtistSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested artist element on success.", "identifier": "GetArtistResponse" })

export type Artist = { readonly "id": string, readonly "name": string, readonly "artistImageUrl"?: string, readonly "starred"?: string, readonly "userRating"?: number, readonly "averageRating"?: number } & { readonly [x: string]: Schema.Json }

export const Artist = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "Artist id" }), "name": Schema.String.annotate({ "description": "Artist name" }), "artistImageUrl": Schema.optionalKey(Schema.String.annotate({ "description": "Artist image url" })), "starred": Schema.optionalKey(Schema.String.annotate({ "description": "Artist starred date [ISO 8601]", "format": "date-time" })), "userRating": Schema.optionalKey(Schema.Number.annotate({ "description": "Artist rating [1-5]" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(5).annotate({ "expected": "a value less than or equal to 5" }))), "averageRating": Schema.optionalKey(Schema.Number.annotate({ "description": "Artist average rating [1.0-5.0]" }).check(Schema.isFinite().annotate({ "expected": "a finite number" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" })).check(Schema.isLessThanOrEqualTo(5).annotate({ "expected": "a value less than or equal to 5" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Artist details.", "identifier": "Artist" })

export type ArtistInfo = { readonly "biography"?: string, readonly "musicBrainzId"?: string, readonly "lastFmUrl"?: string, readonly "smallImageUrl"?: string, readonly "mediumImageUrl"?: string, readonly "largeImageUrl"?: string, readonly "similarArtist"?: globalThis.ReadonlyArray<Artist> } & { readonly [x: string]: Schema.Json }

export const ArtistInfo = Schema.StructWithRest(Schema.Struct({ "biography": Schema.optionalKey(Schema.String.annotate({ "description": "Artist biography" })), "musicBrainzId": Schema.optionalKey(Schema.String.annotate({ "description": "Artist musicBrainzId" })), "lastFmUrl": Schema.optionalKey(Schema.String.annotate({ "description": "Artist lastFmUrl" })), "smallImageUrl": Schema.optionalKey(Schema.String.annotate({ "description": "Artist smallImageUrl" })), "mediumImageUrl": Schema.optionalKey(Schema.String.annotate({ "description": "Artist mediumImageUrl" })), "largeImageUrl": Schema.optionalKey(Schema.String.annotate({ "description": "Artist largeImageUrl" })), "similarArtist": Schema.optionalKey(Schema.Array(Artist).annotate({ "description": "Similar artists" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Artist info.", "identifier": "ArtistInfo" })

export type GetArtistInfoSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "artistInfo": ArtistInfo } & { readonly [x: string]: Schema.Json }

export const GetArtistInfoSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "artistInfo": ArtistInfo }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetArtistInfoSuccessResponse" })

export type GetArtistInfoResponse = { readonly "subsonic-response"?: GetArtistInfoSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetArtistInfoResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetArtistInfoSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested artistInfo element on success.", "identifier": "GetArtistInfoResponse" })

export type ArtistInfo2 = { readonly "biography"?: string, readonly "musicBrainzId"?: string, readonly "lastFmUrl"?: string, readonly "smallImageUrl"?: string, readonly "mediumImageUrl"?: string, readonly "largeImageUrl"?: string, readonly "similarArtist"?: globalThis.ReadonlyArray<ArtistID3> } & { readonly [x: string]: Schema.Json }

export const ArtistInfo2 = Schema.StructWithRest(Schema.Struct({ "biography": Schema.optionalKey(Schema.String.annotate({ "description": "Artist biography" })), "musicBrainzId": Schema.optionalKey(Schema.String.annotate({ "description": "Artist musicBrainzId" })), "lastFmUrl": Schema.optionalKey(Schema.String.annotate({ "description": "Artist lastFmUrl" })), "smallImageUrl": Schema.optionalKey(Schema.String.annotate({ "description": "Artist smallImageUrl" })), "mediumImageUrl": Schema.optionalKey(Schema.String.annotate({ "description": "Artist mediumImageUrl" })), "largeImageUrl": Schema.optionalKey(Schema.String.annotate({ "description": "Artist largeImageUrl" })), "similarArtist": Schema.optionalKey(Schema.Array(ArtistID3).annotate({ "description": "Similar artists" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Artist info.", "identifier": "ArtistInfo2" })

export type GetArtistInfo2SuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "artistInfo2": ArtistInfo2 } & { readonly [x: string]: Schema.Json }

export const GetArtistInfo2SuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "artistInfo2": ArtistInfo2 }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetArtistInfo2SuccessResponse" })

export type GetArtistInfo2Response = { readonly "subsonic-response"?: GetArtistInfo2SuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetArtistInfo2Response = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetArtistInfo2SuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested artistInfo2 element on success.", "identifier": "GetArtistInfo2Response" })

export type IndexID3 = { readonly "name": string, readonly "artist"?: globalThis.ReadonlyArray<ArtistID3> } & { readonly [x: string]: Schema.Json }

export const IndexID3 = Schema.StructWithRest(Schema.Struct({ "name": Schema.String.annotate({ "description": "Index name" }), "artist": Schema.optionalKey(Schema.Array(ArtistID3).annotate({ "description": "Artist list" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "An indexed artist list by ID3 tags.", "identifier": "IndexID3" })

export type ArtistsID3 = { readonly "ignoredArticles"?: string, readonly "index"?: globalThis.ReadonlyArray<IndexID3> } & { readonly [x: string]: Schema.Json }

export const ArtistsID3 = Schema.StructWithRest(Schema.Struct({ "ignoredArticles": Schema.optionalKey(Schema.String.annotate({ "description": "List of ignored articles space separated" })), "index": Schema.optionalKey(Schema.Array(IndexID3).annotate({ "description": "Index list" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A list of indexed Artists.", "identifier": "ArtistsID3" })

export type GetArtistsSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "artists": ArtistsID3 } & { readonly [x: string]: Schema.Json }

export const GetArtistsSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "artists": ArtistsID3 }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetArtistsSuccessResponse" })

export type GetArtistsResponse = { readonly "subsonic-response"?: GetArtistsSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetArtistsResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetArtistsSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested artists element on success.", "identifier": "GetArtistsResponse" })

export type Bookmark = { readonly "position": number, readonly "username": string, readonly "comment"?: string, readonly "created": string, readonly "changed": string, readonly "entry": Child } & { readonly [x: string]: Schema.Json }

export const Bookmark = Schema.StructWithRest(Schema.Struct({ "position": Schema.Number.annotate({ "description": "Bookmark position in milliseconds" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "username": Schema.String.annotate({ "description": "Username" }), "comment": Schema.optionalKey(Schema.String.annotate({ "description": "Bookmark comment" })), "created": Schema.String.annotate({ "description": "Bookmark creation date [ISO 8601]", "format": "date-time" }), "changed": Schema.String.annotate({ "description": "Bookmark last updated date [ISO 8601]", "format": "date-time" }), "entry": Schema.suspend((): Schema.Codec<Child> => Child).annotate({ "description": "The bookmark file" }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A bookmark.", "identifier": "Bookmark" })

export type Bookmarks = { readonly "bookmark"?: globalThis.ReadonlyArray<Bookmark> } & { readonly [x: string]: Schema.Json }

export const Bookmarks = Schema.StructWithRest(Schema.Struct({ "bookmark": Schema.optionalKey(Schema.Array(Bookmark).annotate({ "description": "List of bookmark" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Bookmarks list.", "identifier": "Bookmarks" })

export type GetBookmarksSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "bookmarks": Bookmarks } & { readonly [x: string]: Schema.Json }

export const GetBookmarksSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "bookmarks": Bookmarks }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetBookmarksSuccessResponse" })

export type GetBookmarksResponse = { readonly "subsonic-response"?: GetBookmarksSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetBookmarksResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetBookmarksSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested bookmarks element on success.", "identifier": "GetBookmarksResponse" })

export type ChatMessage = { readonly "username": string, readonly "time": number, readonly "message": string } & { readonly [x: string]: Schema.Json }

export const ChatMessage = Schema.StructWithRest(Schema.Struct({ "username": Schema.String.annotate({ "description": "Username" }), "time": Schema.Number.annotate({ "description": "Time in millis since Jan 1 1970" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "message": Schema.String.annotate({ "description": "The message" }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A chatMessage.", "identifier": "ChatMessage" })

export type ChatMessages = { readonly "chatMessage"?: globalThis.ReadonlyArray<ChatMessage> } & { readonly [x: string]: Schema.Json }

export const ChatMessages = Schema.StructWithRest(Schema.Struct({ "chatMessage": Schema.optionalKey(Schema.Array(ChatMessage).annotate({ "description": "List of chatMessage" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Chat messages list.", "identifier": "ChatMessages" })

export type GetChatMessagesSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "chatMessages": ChatMessages } & { readonly [x: string]: Schema.Json }

export const GetChatMessagesSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "chatMessages": ChatMessages }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetChatMessagesSuccessResponse" })

export type GetChatMessagesResponse = { readonly "subsonic-response"?: GetChatMessagesSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetChatMessagesResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetChatMessagesSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested chatMessages element on success.", "identifier": "GetChatMessagesResponse" })

export type Genre = { readonly "value": string, readonly "songCount": number, readonly "albumCount": number } & { readonly [x: string]: Schema.Json }

export const Genre = Schema.StructWithRest(Schema.Struct({ "value": Schema.String.annotate({ "description": "Genre name" }), "songCount": Schema.Number.annotate({ "description": "Genre song count" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "albumCount": Schema.Number.annotate({ "description": "Genre album count" }).check(Schema.isInt().annotate({ "expected": "an integer" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A genre.", "identifier": "Genre" })

export type Genres = { readonly "genre"?: globalThis.ReadonlyArray<Genre> } & { readonly [x: string]: Schema.Json }

export const Genres = Schema.StructWithRest(Schema.Struct({ "genre": Schema.optionalKey(Schema.Array(Genre).annotate({ "description": "List of genre" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Genres list.", "identifier": "Genres" })

export type GetGenresSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "genres": Genres } & { readonly [x: string]: Schema.Json }

export const GetGenresSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "genres": Genres }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetGenresSuccessResponse" })

export type GetGenresResponse = { readonly "subsonic-response"?: GetGenresSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetGenresResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetGenresSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested genres element on success.", "identifier": "GetGenresResponse" })

export type Index = { readonly "name": string, readonly "artist"?: globalThis.ReadonlyArray<Artist> } & { readonly [x: string]: Schema.Json }

export const Index = Schema.StructWithRest(Schema.Struct({ "name": Schema.String.annotate({ "description": "Index name" }), "artist": Schema.optionalKey(Schema.Array(Artist).annotate({ "description": "Artist list" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "An indexed artist list.", "identifier": "Index" })

export type Indexes = { readonly "ignoredArticles": string, readonly "lastModified": number, readonly "shortcut"?: globalThis.ReadonlyArray<Artist>, readonly "child"?: globalThis.ReadonlyArray<Child>, readonly "index"?: globalThis.ReadonlyArray<Index> } & { readonly [x: string]: Schema.Json }

export const Indexes = Schema.StructWithRest(Schema.Struct({ "ignoredArticles": Schema.String.annotate({ "description": "The ignored articles" }), "lastModified": Schema.Number.annotate({ "description": "Last time the index was modified in milliseconds after January 1, 1970 UTC" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "shortcut": Schema.optionalKey(Schema.Array(Artist).annotate({ "description": "Shortcut" })), "child": Schema.optionalKey(Schema.Array(Child).annotate({ "description": "Array of children" })), "index": Schema.optionalKey(Schema.Array(Index).annotate({ "description": "Indexed artists" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Artist list.", "identifier": "Indexes" })

export type GetIndexesSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "indexes": Indexes } & { readonly [x: string]: Schema.Json }

export const GetIndexesSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "indexes": Indexes }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetIndexesSuccessResponse" })

export type GetIndexesResponse = { readonly "subsonic-response"?: GetIndexesSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetIndexesResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetIndexesSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested indexes element on success.", "identifier": "GetIndexesResponse" })

export type InternetRadioStation = { readonly "id": string, readonly "name": string, readonly "streamUrl": string, readonly "homePageUrl"?: string, readonly "coverArt"?: string } & { readonly [x: string]: Schema.Json }

export const InternetRadioStation = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The Id" }), "name": Schema.String.annotate({ "description": "The name" }), "streamUrl": Schema.String.annotate({ "description": "The streamUrl" }), "homePageUrl": Schema.optionalKey(Schema.String.annotate({ "description": "The home page URL for the station." })), "coverArt": Schema.optionalKey(Schema.String.annotate({ "description": "The cover art id." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "An internetRadioStation.", "identifier": "InternetRadioStation" })

export type InternetRadioStations = { readonly "internetRadioStation"?: globalThis.ReadonlyArray<InternetRadioStation> } & { readonly [x: string]: Schema.Json }

export const InternetRadioStations = Schema.StructWithRest(Schema.Struct({ "internetRadioStation": Schema.optionalKey(Schema.Array(InternetRadioStation).annotate({ "description": "A list of internetRadioStation" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "internetRadioStations.", "identifier": "InternetRadioStations" })

export type GetInternetRadioStationsSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "internetRadioStations": InternetRadioStations } & { readonly [x: string]: Schema.Json }

export const GetInternetRadioStationsSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "internetRadioStations": InternetRadioStations }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetInternetRadioStationsSuccessResponse" })

export type GetInternetRadioStationsResponse = { readonly "subsonic-response"?: GetInternetRadioStationsSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetInternetRadioStationsResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetInternetRadioStationsSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested internetRadioStations element on success.", "identifier": "GetInternetRadioStationsResponse" })

export type License = { readonly "valid": boolean, readonly "email"?: string, readonly "licenseExpires"?: string, readonly "trialExpires"?: string } & { readonly [x: string]: Schema.Json }

export const License = Schema.StructWithRest(Schema.Struct({ "valid": Schema.Boolean.annotate({ "description": "The status of the license" }), "email": Schema.optionalKey(Schema.String.annotate({ "description": "User email" })), "licenseExpires": Schema.optionalKey(Schema.String.annotate({ "description": "End of license date. [ISO 8601]", "format": "date-time" })), "trialExpires": Schema.optionalKey(Schema.String.annotate({ "description": "End of trial date. [ISO 8601]", "format": "date-time" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "getLicense result.", "identifier": "License" })

export type GetLicenseSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "license": License } & { readonly [x: string]: Schema.Json }

export const GetLicenseSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "license": License }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetLicenseSuccessResponse" })

export type GetLicenseResponse = { readonly "subsonic-response"?: GetLicenseSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetLicenseResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetLicenseSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested license element on success.", "identifier": "GetLicenseResponse" })

export type Lyrics = { readonly "value": string, readonly "artist"?: string, readonly "title"?: string } & { readonly [x: string]: Schema.Json }

export const Lyrics = Schema.StructWithRest(Schema.Struct({ "value": Schema.String.annotate({ "description": "The lyrics" }), "artist": Schema.optionalKey(Schema.String.annotate({ "description": "The artist name" })), "title": Schema.optionalKey(Schema.String.annotate({ "description": "The song title" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Lyrics.", "identifier": "Lyrics" })

export type GetLyricsSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "lyrics": Lyrics } & { readonly [x: string]: Schema.Json }

export const GetLyricsSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "lyrics": Lyrics }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetLyricsSuccessResponse" })

export type GetLyricsResponse = { readonly "subsonic-response"?: GetLyricsSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetLyricsResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetLyricsSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested lyrics element on success.", "identifier": "GetLyricsResponse" })

export type Line = { readonly "value": string, readonly "start"?: number, readonly "end"?: number } & { readonly [x: string]: Schema.Json }

export const Line = Schema.StructWithRest(Schema.Struct({ "value": Schema.String.annotate({ "description": "The actual text of this line" }), "start": Schema.optionalKey(Schema.Number.annotate({ "description": "The start time of the lyrics, relative to the start time of the track, in milliseconds. If this is not part of synced lyrics, start __must__ be omitted" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "end": Schema.optionalKey(Schema.Number.annotate({ "description": "The optional exact end time of the lyrics on the same track-relative millisecond timeline as start. It is only returned for songLyrics version 2 enhanced responses. When present, start must also be present and end must be greater than or equal to start. Servers must not derive end from the next line's start. If this is not part of synced lyrics, end must be omitted" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "One line of a song lyric", "identifier": "Line" })

export type Agent = { readonly "id": string, readonly "role": "main" | "voice" | "bg" | "group", readonly "name"?: string } & { readonly [x: string]: Schema.Json }

export const Agent = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "Opaque identifier for this agent. The value is only meaningful within the parent structuredLyrics entry and must be unique within that entry" }), "role": Schema.Literals(["main", "voice", "bg", "group"]).annotate({ "description": "Semantic vocal-layer classification for cueLines that reference this agent. One of: main (lead/default vocal layer), voice (additional explicit individual voice part), bg (background vocals), group (group/chorus vocals). When a structuredLyrics entry uses agents for cue-attributed lyrics, it must define exactly one main agent" }), "name": Schema.optionalKey(Schema.String.annotate({ "description": "Optional human-readable label for this agent, such as a singer or character name from the source metadata" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Reusable metadata for a vocal agent within a structuredLyrics entry", "identifier": "Agent" })

export type Cue = { readonly "start": number, readonly "end"?: number, readonly "byteStart": number, readonly "byteEnd": number, readonly "value": string } & { readonly [x: string]: Schema.Json }

export const Cue = Schema.StructWithRest(Schema.Struct({ "start": Schema.Number.annotate({ "description": "Start time in milliseconds" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "end": Schema.optionalKey(Schema.Number.annotate({ "description": "End time in milliseconds. Within a cueLine, end must be either present on all cues or none. When the source provides partial end times, servers must fill missing values (e.g., using the next cue's start, or the cueLine's end for the final cue). When no cues have end times (e.g., Enhanced LRC with start-only timing), end is omitted from all cues. This is a documented contract rule; this schema does not enforce the all-or-none shape structurally" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "byteStart": Schema.Number.annotate({ "description": "Required zero-based inclusive UTF-8 byte offset into the parent cueLine.value where this cue begins. The parent cueLine must include value, and the offsets must be calculated against the final cueLine.value with no normalization step" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })), "byteEnd": Schema.Number.annotate({ "description": "Required zero-based inclusive UTF-8 byte offset into the parent cueLine.value where this cue ends. byteStart must be less than or equal to byteEnd, the parent cueLine must include value, and the offsets must be calculated against the final cueLine.value with no normalization step. This schema does not enforce the cross-field ordering constraint structurally" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })), "value": Schema.String.annotate({ "description": "The text of this word or syllable" }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A word or syllable cue within a cueLine", "identifier": "Cue" })

export type CueLine = { readonly "index": number, readonly "start"?: number, readonly "end"?: number, readonly "value": string, readonly "agentId"?: string, readonly "cue": globalThis.ReadonlyArray<Cue> } & { readonly [x: string]: Schema.Json }

export const CueLine = Schema.StructWithRest(Schema.Struct({ "index": Schema.Number.annotate({ "description": "Zero-based index into the parent line array this cueLine corresponds to" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "start": Schema.optionalKey(Schema.Number.annotate({ "description": "Start time in milliseconds (may differ from the parent line if cues are more precise)" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "end": Schema.optionalKey(Schema.Number.annotate({ "description": "End time in milliseconds" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "value": Schema.String.annotate({ "description": "Required full text for this cueLine. When agent attribution splits one parent line into multiple cueLines, this is the text for that cueLine's agent/layer, not necessarily the parent line's combined text. Nested cue byteStart and byteEnd offsets are always calculated against this exact final UTF-8 string" }), "agentId": Schema.optionalKey(Schema.String.annotate({ "description": "Opaque identifier referencing an agent in the same structuredLyrics entry. If the parent structuredLyrics entry includes agents, every cueLine in that entry must include agentId, and the value must match exactly one agents[].id in that entry. If the parent entry does not include agents, cueLines must not include agentId. When multiple cueLines share the same index, the cueLine whose referenced agent has role main must come first" })), "cue": Schema.Array(Cue).annotate({ "description": "Ordered list of word/syllable cues. Every cue includes required byteStart and byteEnd offsets into value" }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Word/syllable-level timing data for a lyrics line or agent layer", "identifier": "CueLine" })

export type StructuredLyrics = { readonly "lang": string, readonly "synced": boolean, readonly "line": globalThis.ReadonlyArray<Line>, readonly "displayArtist"?: string, readonly "displayTitle"?: string, readonly "offset"?: number, readonly "kind"?: "main" | "translation" | "pronunciation", readonly "agents"?: globalThis.ReadonlyArray<Agent>, readonly "cueLine"?: globalThis.ReadonlyArray<CueLine> } & { readonly [x: string]: Schema.Json }

export const StructuredLyrics = Schema.StructWithRest(Schema.Struct({ "lang": Schema.String.annotate({ "description": "The lyrics language (ideally ISO 639). If the language is unknown (e.g. lrc file), the server must return `und` (ISO standard) or `xxx` (common value for taggers). Ideally, the server will return lang as an ISO 639 (2/3) code. However, tagged files and external lyrics can come with any value as a potential language code, so clients should take care when displaying lang.\n\nFurthermore, there is special behavior for the value xxx. While not an ISO code, it is commonly used by taggers and other parsing software. Clients should treat xxx as not having a specified language (equivalent to the und code)." }), "synced": Schema.Boolean.annotate({ "description": "True if the lyrics are synced, false otherwise" }), "line": Schema.Array(Line).annotate({ "description": "The actual lyrics. Ordered by start time (synced) or appearance order (unsynced)" }), "displayArtist": Schema.optionalKey(Schema.String.annotate({ "description": "The artist name to display. This could be the localized name, or any other value" })), "displayTitle": Schema.optionalKey(Schema.String.annotate({ "description": "The title to display. This could be the song title (localized), or any other value" })), "offset": Schema.optionalKey(Schema.Number.annotate({ "description": "The offset to apply to all lyrics, in milliseconds. Positive means lyrics appear sooner, negative means later. If not included, the offset must be assumed to be 0" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "kind": Schema.optionalKey(Schema.Literals(["main", "translation", "pronunciation"]).annotate({ "description": "The primary lyric-layer classification for this structuredLyrics entry. One of: main (primary vocals for this entry, default if omitted), translation (a translation of another lyric layer into another language), pronunciation (a phonetic/romanized rendering, e.g. romaji for Japanese, pinyin for Chinese). Tracks are independent across kind values; clients should not assume 1:1 line or cue alignment between entries. Only returned when enhanced=true" })), "agents": Schema.optionalKey(Schema.Array(Agent).annotate({ "description": "Reusable per-track attribution metadata for cueLine entries. When present, agents must contain at least one entry, and each agents[].id must be unique within this structuredLyrics entry. Agents are optional for simple unattributed single-layer lyrics. When a structuredLyrics entry represents multiple vocal agents or layers, it must include agents; a single-agent attributed or default entry may also include agents, and if it does, exactly one agent must use role main. Agents should not be emitted without cueLine data" }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" }))), "cueLine": Schema.optionalKey(Schema.Array(CueLine).annotate({ "description": "Word/syllable-level timing data. Each cueLine corresponds to a line in this structuredLyrics entry by its index field. Every cueLine includes value, and every cue includes byteStart and byteEnd offsets into that exact string. When agents split one parent line into multiple cueLines, each cueLine.value is the renderable text for that agent/layer, not necessarily the parent line's combined text. If agents is present, every cueLine in the entry must include agentId, and each agentId must match exactly one agents[].id in that entry. If agents is absent, cueLines must not include agentId. Only returned when enhanced=true and synced is true" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Structured lyrics", "identifier": "StructuredLyrics" })

export type LyricsList = { readonly "structuredLyrics"?: globalThis.ReadonlyArray<StructuredLyrics> } & { readonly [x: string]: Schema.Json }

export const LyricsList = Schema.StructWithRest(Schema.Struct({ "structuredLyrics": Schema.optionalKey(Schema.Array(StructuredLyrics).annotate({ "description": "Structured lyrics. There can be multiple lyrics of the same type with the same language" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "List of structured lyrics", "identifier": "LyricsList" })

export type GetLyricsBySongIdSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "lyricsList": LyricsList } & { readonly [x: string]: Schema.Json }

export const GetLyricsBySongIdSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "lyricsList": LyricsList }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetLyricsBySongIdSuccessResponse" })

export type GetLyricsBySongIdResponse = { readonly "subsonic-response"?: GetLyricsBySongIdSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetLyricsBySongIdResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetLyricsBySongIdSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested lyricsList", "identifier": "GetLyricsBySongIdResponse" })

export type Directory = { readonly "id": string, readonly "parent"?: string, readonly "name": string, readonly "starred"?: string, readonly "userRating"?: number, readonly "averageRating"?: number, readonly "playCount"?: number, readonly "child"?: globalThis.ReadonlyArray<Child> } & { readonly [x: string]: Schema.Json }

export const Directory = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The id" }), "parent": Schema.optionalKey(Schema.String.annotate({ "description": "Parent item" })), "name": Schema.String.annotate({ "description": "The directory name" }), "starred": Schema.optionalKey(Schema.String.annotate({ "description": "Starred date [ISO 8601]", "format": "date-time" })), "userRating": Schema.optionalKey(Schema.Number.annotate({ "description": "The user rating [1-5]" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(5).annotate({ "expected": "a value less than or equal to 5" }))), "averageRating": Schema.optionalKey(Schema.Number.annotate({ "description": "The average rating [1-5]" }).check(Schema.isFinite().annotate({ "expected": "a finite number" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" })).check(Schema.isLessThanOrEqualTo(5).annotate({ "expected": "a value less than or equal to 5" }))), "playCount": Schema.optionalKey(Schema.Number.annotate({ "description": "The play count" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "child": Schema.optionalKey(Schema.Array(Child).annotate({ "description": "The directory content" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Directory.", "identifier": "Directory" })

export type GetMusicDirectorySuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "directory": Directory } & { readonly [x: string]: Schema.Json }

export const GetMusicDirectorySuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "directory": Directory }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetMusicDirectorySuccessResponse" })

export type GetMusicDirectoryResponse = { readonly "subsonic-response"?: GetMusicDirectorySuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetMusicDirectoryResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetMusicDirectorySuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested directory element on success.", "identifier": "GetMusicDirectoryResponse" })

export type MusicFolder = { readonly "id": number, readonly "name"?: string } & { readonly [x: string]: Schema.Json }

export const MusicFolder = Schema.StructWithRest(Schema.Struct({ "id": Schema.Number.annotate({ "description": "The id" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "name": Schema.optionalKey(Schema.String.annotate({ "description": "The folder name" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "MusicFolder.", "identifier": "MusicFolder" })

export type MusicFolders = { readonly "musicFolder"?: globalThis.ReadonlyArray<MusicFolder> } & { readonly [x: string]: Schema.Json }

export const MusicFolders = Schema.StructWithRest(Schema.Struct({ "musicFolder": Schema.optionalKey(Schema.Array(MusicFolder).annotate({ "description": "The folders" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "MusicFolders.", "identifier": "MusicFolders" })

export type GetMusicFoldersSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "musicFolders": MusicFolders } & { readonly [x: string]: Schema.Json }

export const GetMusicFoldersSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "musicFolders": MusicFolders }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetMusicFoldersSuccessResponse" })

export type GetMusicFoldersResponse = { readonly "subsonic-response"?: GetMusicFoldersSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetMusicFoldersResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetMusicFoldersSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested musicFolders element on success.", "identifier": "GetMusicFoldersResponse" })

export type PodcastStatus = "new" | "downloading" | "completed" | "error" | "deleted" | "skipped"

export const PodcastStatus = Schema.Literals(["new", "downloading", "completed", "error", "deleted", "skipped"]).annotate({ "description": "An enumeration of possible podcast statuses", "identifier": "PodcastStatus" })

export type PodcastEpisode = { readonly "id": string, readonly "parent"?: string, readonly "isDir": boolean, readonly "title": string, readonly "album"?: string, readonly "artist"?: string, readonly "track"?: number, readonly "year"?: number, readonly "genre"?: string, readonly "coverArt"?: string, readonly "size"?: number, readonly "contentType"?: string, readonly "suffix"?: string, readonly "transcodedContentType"?: string, readonly "transcodedSuffix"?: string, readonly "duration"?: number, readonly "bitRate"?: number, readonly "bitDepth"?: number, readonly "samplingRate"?: number, readonly "channelCount"?: number, readonly "path"?: string, readonly "isVideo"?: boolean, readonly "userRating"?: number, readonly "averageRating"?: number, readonly "playCount"?: number, readonly "discNumber"?: number, readonly "created"?: string, readonly "starred"?: string, readonly "albumId"?: string, readonly "artistId"?: string, readonly "type"?: GenericMediaType, readonly "mediaType"?: MediaType, readonly "bookmarkPosition"?: number, readonly "originalWidth"?: number, readonly "originalHeight"?: number, readonly "played"?: string, readonly "bpm"?: number, readonly "comment"?: string, readonly "sortName"?: string, readonly "musicBrainzId"?: string, readonly "isrc"?: globalThis.ReadonlyArray<string>, readonly "genres"?: globalThis.ReadonlyArray<ItemGenre>, readonly "artists"?: globalThis.ReadonlyArray<ArtistID3>, readonly "displayArtist"?: string, readonly "albumArtists"?: globalThis.ReadonlyArray<ArtistID3>, readonly "displayAlbumArtist"?: string, readonly "contributors"?: globalThis.ReadonlyArray<Contributor>, readonly "displayComposer"?: string, readonly "moods"?: globalThis.ReadonlyArray<string>, readonly "replayGain"?: ReplayGain, readonly "explicitStatus"?: ExplicitStatus, readonly "works"?: globalThis.ReadonlyArray<{ readonly "name": string, readonly "musicBrainzId"?: string } & { readonly [x: string]: Schema.Json }>, readonly "movements"?: globalThis.ReadonlyArray<{ readonly "name": string, readonly "number"?: number, readonly "count"?: number } & { readonly [x: string]: Schema.Json }>, readonly "groupings"?: globalThis.ReadonlyArray<string>, readonly "streamId"?: string, readonly "channelId": string, readonly "description"?: string, readonly "status": PodcastStatus, readonly "publishDate"?: string } & { readonly [x: string]: Schema.Json }

export const PodcastEpisode = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The id of the media." }), "parent": Schema.optionalKey(Schema.String.annotate({ "description": "The id of the parent (folder/album)" })), "isDir": Schema.Boolean.annotate({ "description": "The media is a directory" }), "title": Schema.String.annotate({ "description": "The media name." }), "album": Schema.optionalKey(Schema.String.annotate({ "description": "The album name." })), "artist": Schema.optionalKey(Schema.String.annotate({ "description": "The artist name." })), "track": Schema.optionalKey(Schema.Number.annotate({ "description": "The track number." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "year": Schema.optionalKey(Schema.Number.annotate({ "description": "The media year." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "genre": Schema.optionalKey(Schema.String.annotate({ "description": "The media genre" })), "coverArt": Schema.optionalKey(Schema.String.annotate({ "description": "The coverArt id." })), "size": Schema.optionalKey(Schema.Number.annotate({ "description": "A file size of the media." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "contentType": Schema.optionalKey(Schema.String.annotate({ "description": "The mimeType of the media." })), "suffix": Schema.optionalKey(Schema.String.annotate({ "description": "The file suffix of the media." })), "transcodedContentType": Schema.optionalKey(Schema.String.annotate({ "description": "The transcoded mediaType if transcoding should happen." })), "transcodedSuffix": Schema.optionalKey(Schema.String.annotate({ "description": "The file suffix of the transcoded media." })), "duration": Schema.optionalKey(Schema.Number.annotate({ "description": "The duration of the media in seconds." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "bitRate": Schema.optionalKey(Schema.Number.annotate({ "description": "The bitrate of the media." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "bitDepth": Schema.optionalKey(Schema.Number.annotate({ "description": "The bit depth of the media." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "samplingRate": Schema.optionalKey(Schema.Number.annotate({ "description": "The sampling rate of the media." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "channelCount": Schema.optionalKey(Schema.Number.annotate({ "description": "The number of channels of the media." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "path": Schema.optionalKey(Schema.String.annotate({ "description": "The full path of the media." })), "isVideo": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Media is a video" })), "userRating": Schema.optionalKey(Schema.Number.annotate({ "description": "The user rating of the media [1-5]" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(5).annotate({ "expected": "a value less than or equal to 5" }))), "averageRating": Schema.optionalKey(Schema.Number.annotate({ "description": "The average rating of the media [1.0-5.0]" }).check(Schema.isFinite().annotate({ "expected": "a finite number" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(5).annotate({ "expected": "a value less than or equal to 5" }))), "playCount": Schema.optionalKey(Schema.Number.annotate({ "description": "The play count." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "discNumber": Schema.optionalKey(Schema.Number.annotate({ "description": "The disc number." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "created": Schema.optionalKey(Schema.String.annotate({ "description": "Date the media was created. [ISO 8601]", "format": "date-time" })), "starred": Schema.optionalKey(Schema.String.annotate({ "description": "Date the media was starred. [ISO 8601]", "format": "date-time" })), "albumId": Schema.optionalKey(Schema.String.annotate({ "description": "The corresponding album id" })), "artistId": Schema.optionalKey(Schema.String.annotate({ "description": "The corresponding artist id" })), "type": Schema.optionalKey(GenericMediaType), "mediaType": Schema.optionalKey(MediaType), "bookmarkPosition": Schema.optionalKey(Schema.Number.annotate({ "description": "The bookmark position in seconds" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "originalWidth": Schema.optionalKey(Schema.Number.annotate({ "description": "The video original Width" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "originalHeight": Schema.optionalKey(Schema.Number.annotate({ "description": "The video original Height" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "played": Schema.optionalKey(Schema.String.annotate({ "description": "Date the album was last played. [ISO 8601]", "format": "date-time" })), "bpm": Schema.optionalKey(Schema.Number.annotate({ "description": "The BPM of the song." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "comment": Schema.optionalKey(Schema.String.annotate({ "description": "The comment tag of the song." })), "sortName": Schema.optionalKey(Schema.String.annotate({ "description": "The song sort name." })), "musicBrainzId": Schema.optionalKey(Schema.String.annotate({ "description": "The track MusicBrainzID." })), "isrc": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "The track ISRC(s).", "examples": [["USSM18300073", "DELV42300297"]] })), "genres": Schema.optionalKey(Schema.Array(ItemGenre).annotate({ "description": "The list of all genres of the song." })), "artists": Schema.optionalKey(Schema.Array(ArtistID3).annotate({ "description": "The list of all song artists of the song. (Note: Only the required `ArtistID3` fields should be returned by default)" })), "displayArtist": Schema.optionalKey(Schema.String.annotate({ "description": "The single value display artist." })), "albumArtists": Schema.optionalKey(Schema.Array(ArtistID3).annotate({ "description": "The list of all album artists of the song. (Note: Only the required `ArtistID3` fields should be returned by default)" })), "displayAlbumArtist": Schema.optionalKey(Schema.String.annotate({ "description": "The single value display album artist." })), "contributors": Schema.optionalKey(Schema.Array(Contributor).annotate({ "description": "The list of all contributor artists of the song." })), "displayComposer": Schema.optionalKey(Schema.String.annotate({ "description": "The single value display composer." })), "moods": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "The list of all moods of the song." })), "replayGain": Schema.optionalKey(Schema.suspend((): Schema.Codec<ReplayGain> => ReplayGain).annotate({ "description": "The replay gain data of the song." })), "explicitStatus": Schema.optionalKey(ExplicitStatus), "works": Schema.optionalKey(Schema.Array(Schema.StructWithRest(Schema.Struct({ "name": Schema.String.annotate({ "description": "The work name." }), "musicBrainzId": Schema.optionalKey(Schema.String.annotate({ "description": "The MusicBrainz Work ID." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A work associated with a song." })).annotate({ "description": "The list of works associated with the song." })), "movements": Schema.optionalKey(Schema.Array(Schema.StructWithRest(Schema.Struct({ "name": Schema.String.annotate({ "description": "The movement name." }), "number": Schema.optionalKey(Schema.Number.annotate({ "description": "The movement number." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "count": Schema.optionalKey(Schema.Number.annotate({ "description": "The total number of movements." }).check(Schema.isInt().annotate({ "expected": "an integer" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A movement associated with a song." })).annotate({ "description": "The list of movements associated with the song." })), "groupings": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "The list of groupings associated with the song." })), "streamId": Schema.optionalKey(Schema.String.annotate({ "description": "ID used for streaming podcast" })), "channelId": Schema.String.annotate({ "description": "TID of the podcast channel" }), "description": Schema.optionalKey(Schema.String.annotate({ "description": "Episode description" })), "status": PodcastStatus, "publishDate": Schema.optionalKey(Schema.String.annotate({ "description": "Date the episode was published [ISO 8601]", "format": "date-time" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A podcast episode.", "identifier": "PodcastEpisode" })

export type NewestPodcasts = { readonly "episode"?: globalThis.ReadonlyArray<PodcastEpisode> } & { readonly [x: string]: Schema.Json }

export const NewestPodcasts = Schema.StructWithRest(Schema.Struct({ "episode": Schema.optionalKey(Schema.Array(PodcastEpisode)) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "NewestPodcasts.", "identifier": "NewestPodcasts" })

export type GetNewestPodcastsSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "newestPodcasts": NewestPodcasts } & { readonly [x: string]: Schema.Json }

export const GetNewestPodcastsSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "newestPodcasts": NewestPodcasts }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetNewestPodcastsSuccessResponse" })

export type GetNewestPodcastsResponse = { readonly "subsonic-response"?: GetNewestPodcastsSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetNewestPodcastsResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetNewestPodcastsSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `newestPodcasts` element on success.", "identifier": "GetNewestPodcastsResponse" })

export type NowPlayingEntry = { readonly "id": string, readonly "parent"?: string, readonly "isDir": boolean, readonly "title": string, readonly "album"?: string, readonly "artist"?: string, readonly "track"?: number, readonly "year"?: number, readonly "genre"?: string, readonly "coverArt"?: string, readonly "size"?: number, readonly "contentType"?: string, readonly "suffix"?: string, readonly "transcodedContentType"?: string, readonly "transcodedSuffix"?: string, readonly "duration"?: number, readonly "bitRate"?: number, readonly "bitDepth"?: number, readonly "samplingRate"?: number, readonly "channelCount"?: number, readonly "path"?: string, readonly "isVideo"?: boolean, readonly "userRating"?: number, readonly "averageRating"?: number, readonly "playCount"?: number, readonly "discNumber"?: number, readonly "created"?: string, readonly "starred"?: string, readonly "albumId"?: string, readonly "artistId"?: string, readonly "type"?: GenericMediaType, readonly "mediaType"?: MediaType, readonly "bookmarkPosition"?: number, readonly "originalWidth"?: number, readonly "originalHeight"?: number, readonly "played"?: string, readonly "bpm"?: number, readonly "comment"?: string, readonly "sortName"?: string, readonly "musicBrainzId"?: string, readonly "isrc"?: globalThis.ReadonlyArray<string>, readonly "genres"?: globalThis.ReadonlyArray<ItemGenre>, readonly "artists"?: globalThis.ReadonlyArray<ArtistID3>, readonly "displayArtist"?: string, readonly "albumArtists"?: globalThis.ReadonlyArray<ArtistID3>, readonly "displayAlbumArtist"?: string, readonly "contributors"?: globalThis.ReadonlyArray<Contributor>, readonly "displayComposer"?: string, readonly "moods"?: globalThis.ReadonlyArray<string>, readonly "replayGain"?: ReplayGain, readonly "explicitStatus"?: ExplicitStatus, readonly "works"?: globalThis.ReadonlyArray<{ readonly "name": string, readonly "musicBrainzId"?: string } & { readonly [x: string]: Schema.Json }>, readonly "movements"?: globalThis.ReadonlyArray<{ readonly "name": string, readonly "number"?: number, readonly "count"?: number } & { readonly [x: string]: Schema.Json }>, readonly "groupings"?: globalThis.ReadonlyArray<string>, readonly "username": string, readonly "minutesAgo": number, readonly "playerId": number, readonly "playerName"?: string, readonly "state"?: "starting" | "playing" | "paused" | "stopped", readonly "positionMs"?: number, readonly "playbackRate"?: number } & { readonly [x: string]: Schema.Json }

export const NowPlayingEntry = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The id of the media." }), "parent": Schema.optionalKey(Schema.String.annotate({ "description": "The id of the parent (folder/album)" })), "isDir": Schema.Boolean.annotate({ "description": "The media is a directory" }), "title": Schema.String.annotate({ "description": "The media name." }), "album": Schema.optionalKey(Schema.String.annotate({ "description": "The album name." })), "artist": Schema.optionalKey(Schema.String.annotate({ "description": "The artist name." })), "track": Schema.optionalKey(Schema.Number.annotate({ "description": "The track number." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "year": Schema.optionalKey(Schema.Number.annotate({ "description": "The media year." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "genre": Schema.optionalKey(Schema.String.annotate({ "description": "The media genre" })), "coverArt": Schema.optionalKey(Schema.String.annotate({ "description": "The coverArt id." })), "size": Schema.optionalKey(Schema.Number.annotate({ "description": "A file size of the media." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "contentType": Schema.optionalKey(Schema.String.annotate({ "description": "The mimeType of the media." })), "suffix": Schema.optionalKey(Schema.String.annotate({ "description": "The file suffix of the media." })), "transcodedContentType": Schema.optionalKey(Schema.String.annotate({ "description": "The transcoded mediaType if transcoding should happen." })), "transcodedSuffix": Schema.optionalKey(Schema.String.annotate({ "description": "The file suffix of the transcoded media." })), "duration": Schema.optionalKey(Schema.Number.annotate({ "description": "The duration of the media in seconds." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "bitRate": Schema.optionalKey(Schema.Number.annotate({ "description": "The bitrate of the media." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "bitDepth": Schema.optionalKey(Schema.Number.annotate({ "description": "The bit depth of the media." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "samplingRate": Schema.optionalKey(Schema.Number.annotate({ "description": "The sampling rate of the media." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "channelCount": Schema.optionalKey(Schema.Number.annotate({ "description": "The number of channels of the media." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "path": Schema.optionalKey(Schema.String.annotate({ "description": "The full path of the media." })), "isVideo": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Media is a video" })), "userRating": Schema.optionalKey(Schema.Number.annotate({ "description": "The user rating of the media [1-5]" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(5).annotate({ "expected": "a value less than or equal to 5" }))), "averageRating": Schema.optionalKey(Schema.Number.annotate({ "description": "The average rating of the media [1.0-5.0]" }).check(Schema.isFinite().annotate({ "expected": "a finite number" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(5).annotate({ "expected": "a value less than or equal to 5" }))), "playCount": Schema.optionalKey(Schema.Number.annotate({ "description": "The play count." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "discNumber": Schema.optionalKey(Schema.Number.annotate({ "description": "The disc number." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "created": Schema.optionalKey(Schema.String.annotate({ "description": "Date the media was created. [ISO 8601]", "format": "date-time" })), "starred": Schema.optionalKey(Schema.String.annotate({ "description": "Date the media was starred. [ISO 8601]", "format": "date-time" })), "albumId": Schema.optionalKey(Schema.String.annotate({ "description": "The corresponding album id" })), "artistId": Schema.optionalKey(Schema.String.annotate({ "description": "The corresponding artist id" })), "type": Schema.optionalKey(GenericMediaType), "mediaType": Schema.optionalKey(MediaType), "bookmarkPosition": Schema.optionalKey(Schema.Number.annotate({ "description": "The bookmark position in seconds" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "originalWidth": Schema.optionalKey(Schema.Number.annotate({ "description": "The video original Width" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "originalHeight": Schema.optionalKey(Schema.Number.annotate({ "description": "The video original Height" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "played": Schema.optionalKey(Schema.String.annotate({ "description": "Date the album was last played. [ISO 8601]", "format": "date-time" })), "bpm": Schema.optionalKey(Schema.Number.annotate({ "description": "The BPM of the song." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "comment": Schema.optionalKey(Schema.String.annotate({ "description": "The comment tag of the song." })), "sortName": Schema.optionalKey(Schema.String.annotate({ "description": "The song sort name." })), "musicBrainzId": Schema.optionalKey(Schema.String.annotate({ "description": "The track MusicBrainzID." })), "isrc": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "The track ISRC(s).", "examples": [["USSM18300073", "DELV42300297"]] })), "genres": Schema.optionalKey(Schema.Array(ItemGenre).annotate({ "description": "The list of all genres of the song." })), "artists": Schema.optionalKey(Schema.Array(ArtistID3).annotate({ "description": "The list of all song artists of the song. (Note: Only the required `ArtistID3` fields should be returned by default)" })), "displayArtist": Schema.optionalKey(Schema.String.annotate({ "description": "The single value display artist." })), "albumArtists": Schema.optionalKey(Schema.Array(ArtistID3).annotate({ "description": "The list of all album artists of the song. (Note: Only the required `ArtistID3` fields should be returned by default)" })), "displayAlbumArtist": Schema.optionalKey(Schema.String.annotate({ "description": "The single value display album artist." })), "contributors": Schema.optionalKey(Schema.Array(Contributor).annotate({ "description": "The list of all contributor artists of the song." })), "displayComposer": Schema.optionalKey(Schema.String.annotate({ "description": "The single value display composer." })), "moods": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "The list of all moods of the song." })), "replayGain": Schema.optionalKey(Schema.suspend((): Schema.Codec<ReplayGain> => ReplayGain).annotate({ "description": "The replay gain data of the song." })), "explicitStatus": Schema.optionalKey(ExplicitStatus), "works": Schema.optionalKey(Schema.Array(Schema.StructWithRest(Schema.Struct({ "name": Schema.String.annotate({ "description": "The work name." }), "musicBrainzId": Schema.optionalKey(Schema.String.annotate({ "description": "The MusicBrainz Work ID." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A work associated with a song." })).annotate({ "description": "The list of works associated with the song." })), "movements": Schema.optionalKey(Schema.Array(Schema.StructWithRest(Schema.Struct({ "name": Schema.String.annotate({ "description": "The movement name." }), "number": Schema.optionalKey(Schema.Number.annotate({ "description": "The movement number." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "count": Schema.optionalKey(Schema.Number.annotate({ "description": "The total number of movements." }).check(Schema.isInt().annotate({ "expected": "an integer" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A movement associated with a song." })).annotate({ "description": "The list of movements associated with the song." })), "groupings": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "The list of groupings associated with the song." })), "username": Schema.String.annotate({ "description": "The username" }), "minutesAgo": Schema.Number.annotate({ "description": "Last update" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "playerId": Schema.Number.annotate({ "description": "Player Id" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "playerName": Schema.optionalKey(Schema.String.annotate({ "description": "Player name" })), "state": Schema.optionalKey(Schema.Literals(["starting", "playing", "paused", "stopped"]).annotate({ "description": "Playback state." })), "positionMs": Schema.optionalKey(Schema.Number.annotate({ "description": "Current playback position in milliseconds (Calculated by the server from the last playbackReport call received)" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "playbackRate": Schema.optionalKey(Schema.Number.annotate({ "description": "Playback speed multiplier", "format": "float" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "NowPlayingEntry.", "identifier": "NowPlayingEntry" })

export type NowPlaying = { readonly "entry": globalThis.ReadonlyArray<NowPlayingEntry> } & { readonly [x: string]: Schema.Json }

export const NowPlaying = Schema.StructWithRest(Schema.Struct({ "entry": Schema.Array(NowPlayingEntry).annotate({ "description": "The now playing entries" }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "nowPlaying.", "identifier": "NowPlaying" })

export type GetNowPlayingSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "nowPlaying": NowPlaying } & { readonly [x: string]: Schema.Json }

export const GetNowPlayingSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "nowPlaying": NowPlaying }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetNowPlayingSuccessResponse" })

export type GetNowPlayingResponse = { readonly "subsonic-response"?: GetNowPlayingSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetNowPlayingResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetNowPlayingSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `nowPlaying` element on success.", "identifier": "GetNowPlayingResponse" })

export type OpenSubsonicExtension = { readonly "name": string, readonly "versions": globalThis.ReadonlyArray<number> } & { readonly [x: string]: Schema.Json }

export const OpenSubsonicExtension = Schema.StructWithRest(Schema.Struct({ "name": Schema.String.annotate({ "description": "The name of the extension." }), "versions": Schema.Array(Schema.Int).annotate({ "description": "The list of supported versions of the this extension." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A supported OpenSubsonic API extension.", "identifier": "OpenSubsonicExtension" })

export type GetOpenSubsonicExtensionsSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "openSubsonicExtensions": globalThis.ReadonlyArray<OpenSubsonicExtension> } & { readonly [x: string]: Schema.Json }

export const GetOpenSubsonicExtensionsSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "openSubsonicExtensions": Schema.Array(OpenSubsonicExtension) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetOpenSubsonicExtensionsSuccessResponse" })

export type GetOpenSubsonicExtensionsResponse = { readonly "subsonic-response"?: GetOpenSubsonicExtensionsSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetOpenSubsonicExtensionsResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetOpenSubsonicExtensionsSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `openSubsonicExtensions` element on success.", "identifier": "GetOpenSubsonicExtensionsResponse" })

export type GetPlaylistSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "playlist": PlaylistWithSongs } & { readonly [x: string]: Schema.Json }

export const GetPlaylistSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "playlist": PlaylistWithSongs }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetPlaylistSuccessResponse" })

export type GetPlaylistResponse = { readonly "subsonic-response"?: GetPlaylistSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetPlaylistResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetPlaylistSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested playlist element on success.", "identifier": "GetPlaylistResponse" })

export type Playlist = { readonly "id": string, readonly "name": string, readonly "comment"?: string, readonly "owner"?: string, readonly "public"?: boolean, readonly "songCount": number, readonly "duration": number, readonly "created": string, readonly "changed": string, readonly "coverArt"?: string, readonly "allowedUser"?: globalThis.ReadonlyArray<string>, readonly "readonly"?: boolean, readonly "validUntil"?: string } & { readonly [x: string]: Schema.Json }

export const Playlist = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "Id of the playlist" }), "name": Schema.String.annotate({ "description": "Name of the playlist" }), "comment": Schema.optionalKey(Schema.String.annotate({ "description": "A comment" })), "owner": Schema.optionalKey(Schema.String.annotate({ "description": "Owner of the playlist" })), "public": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Is the playlist public" })), "songCount": Schema.Number.annotate({ "description": "number of songs" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "duration": Schema.Number.annotate({ "description": "Playlist duration in seconds" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "created": Schema.String.annotate({ "description": "Creation date [ISO 8601]", "format": "date-time" }), "changed": Schema.String.annotate({ "description": "Last changed date [ISO 8601]", "format": "date-time" }), "coverArt": Schema.optionalKey(Schema.String.annotate({ "description": "A cover Art Id" })), "allowedUser": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "A list of allowed usernames" })), "readonly": Schema.optionalKey(Schema.Boolean.annotate({ "description": "[OS] If true the playlist cannot be edited by the current user" })), "validUntil": Schema.optionalKey(Schema.String.annotate({ "description": "[OS] Date the playlist contents are considered valid until [ISO 8601]. Empty or absent means no caching guarantee.", "format": "date-time" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Playlist.", "identifier": "Playlist" })

export type Playlists = { readonly "playlist"?: globalThis.ReadonlyArray<Playlist> } & { readonly [x: string]: Schema.Json }

export const Playlists = Schema.StructWithRest(Schema.Struct({ "playlist": Schema.optionalKey(Schema.Array(Playlist).annotate({ "description": "The playlists" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Playlists.", "identifier": "Playlists" })

export type GetPlaylistsSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "playlists": Playlists } & { readonly [x: string]: Schema.Json }

export const GetPlaylistsSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "playlists": Playlists }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetPlaylistsSuccessResponse" })

export type GetPlaylistsResponse = { readonly "subsonic-response"?: GetPlaylistsSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetPlaylistsResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetPlaylistsSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `playlists` element on success.", "identifier": "GetPlaylistsResponse" })

export type PlayQueue = { readonly "current"?: string, readonly "position"?: number, readonly "username": string, readonly "changed": string, readonly "changedBy": string, readonly "entry"?: globalThis.ReadonlyArray<Child> } & { readonly [x: string]: Schema.Json }

export const PlayQueue = Schema.StructWithRest(Schema.Struct({ "current": Schema.optionalKey(Schema.String.annotate({ "description": "ID of currently playing track. This will be provided if one or more entries exists" })), "position": Schema.optionalKey(Schema.Number.annotate({ "description": "Position in milliseconds of currently playing track. If not provided, treat this value as 0" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "username": Schema.String.annotate({ "description": "The user this queue belongs to" }), "changed": Schema.String.annotate({ "description": "Date modified [ISO 8601]", "format": "date-time" }), "changedBy": Schema.String.annotate({ "description": "Name of client app" }), "entry": Schema.optionalKey(Schema.Array(Child).annotate({ "description": "The list of songs in the queue" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "NowPlayingEntry.", "identifier": "PlayQueue" })

export type GetPlayQueueSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "playQueue": PlayQueue } & { readonly [x: string]: Schema.Json }

export const GetPlayQueueSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "playQueue": PlayQueue }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetPlayQueueSuccessResponse" })

export type GetPlayQueueResponse = { readonly "subsonic-response"?: GetPlayQueueSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetPlayQueueResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetPlayQueueSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `playQueue` element on success.", "identifier": "GetPlayQueueResponse" })

export type PlayQueueByIndex = { readonly "currentIndex"?: number, readonly "position"?: number, readonly "username": string, readonly "changed": string, readonly "changedBy": string, readonly "entry"?: globalThis.ReadonlyArray<Child> } & { readonly [x: string]: Schema.Json }

export const PlayQueueByIndex = Schema.StructWithRest(Schema.Struct({ "currentIndex": Schema.optionalKey(Schema.Number.annotate({ "description": "Index of currently playing track.  This must be provided if one or more entries exists" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "position": Schema.optionalKey(Schema.Number.annotate({ "description": "Position in milliseconds of currently playing track. If not provided, treat this value as 0" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "username": Schema.String.annotate({ "description": "The user this queue belongs to" }), "changed": Schema.String.annotate({ "description": "Date modified [ISO 8601]", "format": "date-time" }), "changedBy": Schema.String.annotate({ "description": "Name of client app" }), "entry": Schema.optionalKey(Schema.Array(Child).annotate({ "description": "The list of songs in the queue" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "NowPlayingEntry with queue index.", "identifier": "PlayQueueByIndex" })

export type GetPlayQueueByIndexSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "playQueueByIndex": PlayQueueByIndex } & { readonly [x: string]: Schema.Json }

export const GetPlayQueueByIndexSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "playQueueByIndex": PlayQueueByIndex }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetPlayQueueByIndexSuccessResponse" })

export type GetPlayQueueByIndexResponse = { readonly "subsonic-response"?: GetPlayQueueByIndexSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetPlayQueueByIndexResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetPlayQueueByIndexSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `PlayQueueByIndex` element on success.", "identifier": "GetPlayQueueByIndexResponse" })

export type DirectPlayProfile = { readonly "containers": globalThis.ReadonlyArray<string>, readonly "audioCodecs": globalThis.ReadonlyArray<string>, readonly "protocols": globalThis.ReadonlyArray<"http" | "hls">, readonly "maxAudioChannels"?: number } & { readonly [x: string]: Schema.Json }

export const DirectPlayProfile = Schema.StructWithRest(Schema.Struct({ "containers": Schema.Array(Schema.String.annotate({ "examples": ["mp4"] })).annotate({ "description": "The list of supported containers. An empty array means any containers." }), "audioCodecs": Schema.Array(Schema.String.annotate({ "examples": ["flac"] })).annotate({ "description": "The list of supported codecs. An empty array means any codecs." }), "protocols": Schema.Array(Schema.Literals(["http", "hls"]).annotate({ "examples": ["http"] })).annotate({ "description": "The list of supported protocols. An empty array means any protocols." }), "maxAudioChannels": Schema.optionalKey(Schema.Int) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "title": "DirectPlayProfile", "identifier": "DirectPlayProfile" })

export type TranscodingProfile = { readonly "container": string, readonly "audioCodec": string, readonly "protocol": "http" | "hls", readonly "maxAudioChannels"?: number } & { readonly [x: string]: Schema.Json }

export const TranscodingProfile = Schema.StructWithRest(Schema.Struct({ "container": Schema.String, "audioCodec": Schema.String, "protocol": Schema.Literals(["http", "hls"]), "maxAudioChannels": Schema.optionalKey(Schema.Int) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "title": "TranscodingProfile", "identifier": "TranscodingProfile" })

export type Limitation = { readonly "name": "audioChannels" | "audioBitrate" | "audioProfile" | "audioSamplerate" | "audioBitdepth", readonly "comparison": "Equals" | "NotEquals" | "LessThanEqual" | "GreaterThanEqual", readonly "values": globalThis.ReadonlyArray<string>, readonly "required": boolean } & { readonly [x: string]: Schema.Json }

export const Limitation = Schema.StructWithRest(Schema.Struct({ "name": Schema.Literals(["audioChannels", "audioBitrate", "audioProfile", "audioSamplerate", "audioBitdepth"]).annotate({ "description": "The name of the limitation." }), "comparison": Schema.Literals(["Equals", "NotEquals", "LessThanEqual", "GreaterThanEqual"]).annotate({ "description": "The comparison operator." }), "values": Schema.Array(Schema.String.annotate({ "examples": ["44100"] })).annotate({ "description": "The values to compare against. For LessThanEqual and GreaterThanEqual only the first value will be used." }), "required": Schema.Boolean.annotate({ "description": "Whether this limitation is required." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "title": "Limitation", "identifier": "Limitation" })

export type CodecProfile = { readonly "type": "AudioCodec", readonly "name": string, readonly "limitations"?: globalThis.ReadonlyArray<Limitation> } & { readonly [x: string]: Schema.Json }

export const CodecProfile = Schema.StructWithRest(Schema.Struct({ "type": Schema.Literal("AudioCodec"), "name": Schema.String, "limitations": Schema.optionalKey(Schema.Array(Limitation)) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "title": "CodecProfile", "identifier": "CodecProfile" })

export type ClientInfo = { readonly "name": string, readonly "platform": string, readonly "maxAudioBitrate"?: number, readonly "maxTranscodingAudioBitrate"?: number, readonly "directPlayProfiles"?: globalThis.ReadonlyArray<DirectPlayProfile>, readonly "transcodingProfiles"?: globalThis.ReadonlyArray<TranscodingProfile>, readonly "codecProfiles"?: globalThis.ReadonlyArray<CodecProfile> } & { readonly [x: string]: Schema.Json }

export const ClientInfo = Schema.StructWithRest(Schema.Struct({ "name": Schema.String, "platform": Schema.String, "maxAudioBitrate": Schema.optionalKey(Schema.Int), "maxTranscodingAudioBitrate": Schema.optionalKey(Schema.Int), "directPlayProfiles": Schema.optionalKey(Schema.Array(DirectPlayProfile)), "transcodingProfiles": Schema.optionalKey(Schema.Array(TranscodingProfile)), "codecProfiles": Schema.optionalKey(Schema.Array(CodecProfile)) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "title": "ClientInfo", "identifier": "ClientInfo" })

export type StreamDetails = { readonly "protocol": "http" | "hls", readonly "container": string, readonly "codec": string, readonly "audioChannels"?: number, readonly "audioBitrate"?: number, readonly "audioProfile"?: string, readonly "audioSamplerate"?: number, readonly "audioBitdepth"?: number } & { readonly [x: string]: Schema.Json }

export const StreamDetails = Schema.StructWithRest(Schema.Struct({ "protocol": Schema.Literals(["http", "hls"]), "container": Schema.String, "codec": Schema.String, "audioChannels": Schema.optionalKey(Schema.Int), "audioBitrate": Schema.optionalKey(Schema.Int), "audioProfile": Schema.optionalKey(Schema.String), "audioSamplerate": Schema.optionalKey(Schema.Int), "audioBitdepth": Schema.optionalKey(Schema.Int) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "title": "StreamDetails", "identifier": "StreamDetails" })

export type TranscodeDecision = { readonly "canDirectPlay": boolean, readonly "canTranscode": boolean, readonly "transcodeReason"?: globalThis.ReadonlyArray<string>, readonly "errorReason"?: string, readonly "transcodeParams"?: string, readonly "sourceStream"?: StreamDetails, readonly "transcodeStream"?: StreamDetails } & { readonly [x: string]: Schema.Json }

export const TranscodeDecision = Schema.StructWithRest(Schema.Struct({ "canDirectPlay": Schema.Boolean, "canTranscode": Schema.Boolean, "transcodeReason": Schema.optionalKey(Schema.Array(Schema.String)), "errorReason": Schema.optionalKey(Schema.String.annotate({ "default": "" })), "transcodeParams": Schema.optionalKey(Schema.String), "sourceStream": Schema.optionalKey(StreamDetails), "transcodeStream": Schema.optionalKey(StreamDetails) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "title": "TranscodeDecision", "identifier": "TranscodeDecision" })

export type GetPodcastEpisodeSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "podcastEpisode": PodcastEpisode } & { readonly [x: string]: Schema.Json }

export const GetPodcastEpisodeSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "podcastEpisode": PodcastEpisode }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetPodcastEpisodeSuccessResponse" })

export type GetPodcastEpisodeResponse = { readonly "subsonic-response"?: GetPodcastEpisodeSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetPodcastEpisodeResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetPodcastEpisodeSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `podcastEpisode` element on success.", "identifier": "GetPodcastEpisodeResponse" })

export type PodcastChannel = { readonly "id": string, readonly "url": string, readonly "title"?: string, readonly "description"?: string, readonly "coverArt"?: string, readonly "originalImageUrl"?: string, readonly "status": PodcastStatus, readonly "errorMessage"?: string, readonly "episode"?: globalThis.ReadonlyArray<PodcastEpisode> } & { readonly [x: string]: Schema.Json }

export const PodcastChannel = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The channel ID" }), "url": Schema.String.annotate({ "description": "Podcast channel URL" }), "title": Schema.optionalKey(Schema.String.annotate({ "description": "The channel title" })), "description": Schema.optionalKey(Schema.String.annotate({ "description": "The channel description" })), "coverArt": Schema.optionalKey(Schema.String.annotate({ "description": "ID used for retrieving cover art" })), "originalImageUrl": Schema.optionalKey(Schema.String.annotate({ "description": "URL for original image of podcast channel" })), "status": PodcastStatus, "errorMessage": Schema.optionalKey(Schema.String.annotate({ "description": "An error message" })), "episode": Schema.optionalKey(Schema.Array(PodcastEpisode).annotate({ "description": "Podcast episodes with this channel" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A Podcast channel", "identifier": "PodcastChannel" })

export type Podcasts = { readonly "channel"?: globalThis.ReadonlyArray<PodcastChannel> } & { readonly [x: string]: Schema.Json }

export const Podcasts = Schema.StructWithRest(Schema.Struct({ "channel": Schema.optionalKey(Schema.Array(PodcastChannel).annotate({ "description": "Podcast channel(s)" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Podcasts.", "identifier": "Podcasts" })

export type GetPodcastsSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "podcasts": Podcasts } & { readonly [x: string]: Schema.Json }

export const GetPodcastsSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "podcasts": Podcasts }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetPodcastsSuccessResponse" })

export type GetPodcastsResponse = { readonly "subsonic-response"?: GetPodcastsSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetPodcastsResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetPodcastsSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `podcasts` element on success.", "identifier": "GetPodcastsResponse" })

export type Songs = { readonly "song"?: globalThis.ReadonlyArray<Child> } & { readonly [x: string]: Schema.Json }

export const Songs = Schema.StructWithRest(Schema.Struct({ "song": Schema.optionalKey(Schema.Array(Child).annotate({ "description": "List of songs" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Songs list.", "identifier": "Songs" })

export type GetRandomSongsSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "randomSongs": Songs } & { readonly [x: string]: Schema.Json }

export const GetRandomSongsSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "randomSongs": Songs }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetRandomSongsSuccessResponse" })

export type GetRandomSongsResponse = { readonly "subsonic-response"?: GetRandomSongsSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetRandomSongsResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetRandomSongsSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `randomSongs` element on success.", "identifier": "GetRandomSongsResponse" })

export type ScanStatus = { readonly "scanning": boolean, readonly "count"?: number } & { readonly [x: string]: Schema.Json }

export const ScanStatus = Schema.StructWithRest(Schema.Struct({ "scanning": Schema.Boolean.annotate({ "description": "The status of the scan" }), "count": Schema.optionalKey(Schema.Number.annotate({ "description": "Scanned item count" }).check(Schema.isInt().annotate({ "expected": "an integer" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Scan status information.", "identifier": "ScanStatus" })

export type GetScanStatusSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "scanStatus": ScanStatus } & { readonly [x: string]: Schema.Json }

export const GetScanStatusSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "scanStatus": ScanStatus }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetScanStatusSuccessResponse" })

export type GetScanStatusResponse = { readonly "subsonic-response"?: GetScanStatusSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetScanStatusResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetScanStatusSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `scanStatus` element on success.", "identifier": "GetScanStatusResponse" })

export type GetSharesSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "shares": Shares } & { readonly [x: string]: Schema.Json }

export const GetSharesSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "shares": Shares }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetSharesSuccessResponse" })

export type GetSharesResponse = { readonly "subsonic-response"?: GetSharesSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetSharesResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetSharesSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `shares` element on success.", "identifier": "GetSharesResponse" })

export type SimilarSongs = { readonly "song"?: globalThis.ReadonlyArray<Child> } & { readonly [x: string]: Schema.Json }

export const SimilarSongs = Schema.StructWithRest(Schema.Struct({ "song": Schema.optionalKey(Schema.Array(Child).annotate({ "description": "List of songs" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "SimilarSongs list.", "identifier": "SimilarSongs" })

export type GetSimilarSongsSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "similarSongs": SimilarSongs } & { readonly [x: string]: Schema.Json }

export const GetSimilarSongsSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "similarSongs": SimilarSongs }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetSimilarSongsSuccessResponse" })

export type GetSimilarSongsResponse = { readonly "subsonic-response"?: GetSimilarSongsSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetSimilarSongsResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetSimilarSongsSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `similarSongs` element on success.", "identifier": "GetSimilarSongsResponse" })

export type SimilarSongs2 = { readonly "song"?: globalThis.ReadonlyArray<Child> } & { readonly [x: string]: Schema.Json }

export const SimilarSongs2 = Schema.StructWithRest(Schema.Struct({ "song": Schema.optionalKey(Schema.Array(Child).annotate({ "description": "List of songs" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "SimilarSongs2 list.", "identifier": "SimilarSongs2" })

export type GetSimilarSongs2SuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "similarSongs2": SimilarSongs2 } & { readonly [x: string]: Schema.Json }

export const GetSimilarSongs2SuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "similarSongs2": SimilarSongs2 }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetSimilarSongs2SuccessResponse" })

export type GetSimilarSongs2Response = { readonly "subsonic-response"?: GetSimilarSongs2SuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetSimilarSongs2Response = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetSimilarSongs2SuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `similarSongs2` element on success.", "identifier": "GetSimilarSongs2Response" })

export type GetSonicSimilarTracksSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "sonicMatch": globalThis.ReadonlyArray<SonicMatch> } & { readonly [x: string]: Schema.Json }

export const GetSonicSimilarTracksSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "sonicMatch": Schema.Array(SonicMatch).annotate({ "description": "A list of similar tracks with similarity values." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetSonicSimilarTracksSuccessResponse" })

export type GetSonicSimilarTracksResponse = { readonly "subsonic-response"?: GetSonicSimilarTracksSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetSonicSimilarTracksResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetSonicSimilarTracksSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a direct `sonicMatch` array on success.", "identifier": "GetSonicSimilarTracksResponse" })

export type GetSongSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "song": Child } & { readonly [x: string]: Schema.Json }

export const GetSongSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "song": Child }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetSongSuccessResponse" })

export type GetSongResponse = { readonly "subsonic-response"?: GetSongSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetSongResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetSongSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `song` element on success.", "identifier": "GetSongResponse" })

export type GetSongsByGenreSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "songsByGenre": Songs } & { readonly [x: string]: Schema.Json }

export const GetSongsByGenreSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "songsByGenre": Songs }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetSongsByGenreSuccessResponse" })

export type GetSongsByGenreResponse = { readonly "subsonic-response"?: GetSongsByGenreSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetSongsByGenreResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetSongsByGenreSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `songsByGenre` element on success.", "identifier": "GetSongsByGenreResponse" })

export type Starred = { readonly "artist"?: globalThis.ReadonlyArray<Artist>, readonly "album"?: globalThis.ReadonlyArray<Child>, readonly "song"?: globalThis.ReadonlyArray<Child> } & { readonly [x: string]: Schema.Json }

export const Starred = Schema.StructWithRest(Schema.Struct({ "artist": Schema.optionalKey(Schema.Array(Artist).annotate({ "description": "Starred artists" })), "album": Schema.optionalKey(Schema.Array(Child).annotate({ "description": "Starred albums" })), "song": Schema.optionalKey(Schema.Array(Child).annotate({ "description": "Starred songs" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "starred.", "identifier": "Starred" })

export type GetStarredSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "starred": Starred } & { readonly [x: string]: Schema.Json }

export const GetStarredSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "starred": Starred }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetStarredSuccessResponse" })

export type GetStarredResponse = { readonly "subsonic-response"?: GetStarredSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetStarredResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetStarredSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `starred` element on success.", "identifier": "GetStarredResponse" })

export type Starred2 = { readonly "artist"?: globalThis.ReadonlyArray<ArtistID3>, readonly "album"?: globalThis.ReadonlyArray<AlbumID3>, readonly "song"?: globalThis.ReadonlyArray<Child> } & { readonly [x: string]: Schema.Json }

export const Starred2 = Schema.StructWithRest(Schema.Struct({ "artist": Schema.optionalKey(Schema.Array(ArtistID3).annotate({ "description": "Starred artists" })), "album": Schema.optionalKey(Schema.Array(AlbumID3).annotate({ "description": "Starred albums" })), "song": Schema.optionalKey(Schema.Array(Child).annotate({ "description": "Starred songs" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Starred2.", "identifier": "Starred2" })

export type GetStarred2SuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "starred2": Starred2 } & { readonly [x: string]: Schema.Json }

export const GetStarred2SuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "starred2": Starred2 }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetStarred2SuccessResponse" })

export type GetStarred2Response = { readonly "subsonic-response"?: GetStarred2SuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetStarred2Response = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetStarred2SuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `starred2` element on success.", "identifier": "GetStarred2Response" })

export type TopSongs = { readonly "song"?: globalThis.ReadonlyArray<Child> } & { readonly [x: string]: Schema.Json }

export const TopSongs = Schema.StructWithRest(Schema.Struct({ "song": Schema.optionalKey(Schema.Array(Child).annotate({ "description": "List of songs" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "TopSongs list.", "identifier": "TopSongs" })

export type GetTopSongsSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "topSongs": TopSongs } & { readonly [x: string]: Schema.Json }

export const GetTopSongsSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "topSongs": TopSongs }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetTopSongsSuccessResponse" })

export type GetTopSongsResponse = { readonly "subsonic-response"?: GetTopSongsSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetTopSongsResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetTopSongsSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `topSongs` element on success.", "identifier": "GetTopSongsResponse" })

export type User = { readonly "username": string, readonly "scrobblingEnabled": boolean, readonly "maxBitRate"?: number, readonly "adminRole": boolean, readonly "settingsRole": boolean, readonly "downloadRole": boolean, readonly "uploadRole": boolean, readonly "playlistRole": boolean, readonly "coverArtRole": boolean, readonly "commentRole": boolean, readonly "podcastRole": boolean, readonly "streamRole": boolean, readonly "jukeboxRole": boolean, readonly "shareRole": boolean, readonly "videoConversionRole": boolean, readonly "avatarLastChanged"?: string, readonly "folder"?: globalThis.ReadonlyArray<number> } & { readonly [x: string]: Schema.Json }

export const User = Schema.StructWithRest(Schema.Struct({ "username": Schema.String.annotate({ "description": "Username" }), "scrobblingEnabled": Schema.Boolean.annotate({ "description": "Scrobbling enabled" }), "maxBitRate": Schema.optionalKey(Schema.Int), "adminRole": Schema.Boolean.annotate({ "description": "Whether the user is an admin" }), "settingsRole": Schema.Boolean.annotate({ "description": "Whether the user is can edit settings" }), "downloadRole": Schema.Boolean.annotate({ "description": "Whether the user can download" }), "uploadRole": Schema.Boolean.annotate({ "description": "Whether the user can upload" }), "playlistRole": Schema.Boolean.annotate({ "description": "Whether the user can create playlists" }), "coverArtRole": Schema.Boolean.annotate({ "description": "Whether the user can get cover art" }), "commentRole": Schema.Boolean.annotate({ "description": "Whether the user can create comments" }), "podcastRole": Schema.Boolean.annotate({ "description": "Whether the user can create/refresh podcasts" }), "streamRole": Schema.Boolean.annotate({ "description": "Whether the user can stream" }), "jukeboxRole": Schema.Boolean.annotate({ "description": "Whether the user can control the jukebox" }), "shareRole": Schema.Boolean.annotate({ "description": "Whether the user can create a stream" }), "videoConversionRole": Schema.Boolean.annotate({ "description": "Whether the user can convert videos" }), "avatarLastChanged": Schema.optionalKey(Schema.String.annotate({ "description": "Last time the avatar was changed [ISO 8601]", "format": "date-time" })), "folder": Schema.optionalKey(Schema.Array(Schema.Int).annotate({ "description": "Folder ID(s)" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "user.", "identifier": "User" })

export type GetUserSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "user": User } & { readonly [x: string]: Schema.Json }

export const GetUserSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "user": User }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetUserSuccessResponse" })

export type GetUserResponse = { readonly "subsonic-response"?: GetUserSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetUserResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetUserSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `user` element on success.", "identifier": "GetUserResponse" })

export type Users = { readonly "user"?: globalThis.ReadonlyArray<User> } & { readonly [x: string]: Schema.Json }

export const Users = Schema.StructWithRest(Schema.Struct({ "user": Schema.optionalKey(Schema.Array(User).annotate({ "description": "Array of users" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "users.", "identifier": "Users" })

export type GetUsersSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "users": Users } & { readonly [x: string]: Schema.Json }

export const GetUsersSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "users": Users }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetUsersSuccessResponse" })

export type GetUsersResponse = { readonly "subsonic-response"?: GetUsersSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetUsersResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetUsersSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `user` element on success.", "identifier": "GetUsersResponse" })

export type VideoInfo = { readonly [x: string]: Schema.Json }

export const VideoInfo = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" })).annotate({ "description": "videoInfo. TODO", "identifier": "VideoInfo" })

export type GetVideoInfoSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "videoInfo": VideoInfo } & { readonly [x: string]: Schema.Json }

export const GetVideoInfoSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "videoInfo": VideoInfo }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetVideoInfoSuccessResponse" })

export type GetVideoInfoResponse = { readonly "subsonic-response"?: GetVideoInfoSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetVideoInfoResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetVideoInfoSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `videoInfo` element on success.", "identifier": "GetVideoInfoResponse" })

export type Videos = { readonly [x: string]: Schema.Json }

export const Videos = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" })).annotate({ "description": "videos. TODO", "identifier": "Videos" })

export type GetVideosSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "videos": Videos } & { readonly [x: string]: Schema.Json }

export const GetVideosSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "videos": Videos }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetVideosSuccessResponse" })

export type GetVideosResponse = { readonly "subsonic-response"?: GetVideosSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetVideosResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetVideosSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `videos` element on success.", "identifier": "GetVideosResponse" })

export type JukeboxAction = "get" | "status" | "set" | "start" | "stop" | "skip" | "add" | "clear" | "remove" | "shuffle" | "setGain"

export const JukeboxAction = Schema.Literals(["get", "status", "set", "start", "stop", "skip", "add", "clear", "remove", "shuffle", "setGain"]).annotate({ "description": "JukeBox action.", "identifier": "JukeboxAction" })

export type JukeboxStatus = { readonly "currentIndex": number, readonly "playing": boolean, readonly "volume": number, readonly "position"?: number } & { readonly [x: string]: Schema.Json }

export const JukeboxStatus = Schema.StructWithRest(Schema.Struct({ "currentIndex": Schema.Number.annotate({ "description": "The current index of the song being played" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "playing": Schema.Boolean.annotate({ "description": "Whether the queue is currently playing" }), "volume": Schema.Number.annotate({ "description": "Volume, in a range of [0.0, 1.0]", "format": "float" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(1).annotate({ "expected": "a value less than or equal to 1" })), "position": Schema.optionalKey(Schema.Number.annotate({ "description": "The current position of the track in seconds" }).check(Schema.isInt().annotate({ "expected": "an integer" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "jukeboxStatus.", "identifier": "JukeboxStatus" })

export type JukeboxPlaylist = { readonly "currentIndex": number, readonly "playing": boolean, readonly "volume": number, readonly "position"?: number, readonly "entry"?: globalThis.ReadonlyArray<Child> } & { readonly [x: string]: Schema.Json }

export const JukeboxPlaylist = Schema.StructWithRest(Schema.Struct({ "currentIndex": Schema.Number.annotate({ "description": "The current index of the song being played" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "playing": Schema.Boolean.annotate({ "description": "Whether the queue is currently playing" }), "volume": Schema.Number.annotate({ "description": "Volume, in a range of [0.0, 1.0]", "format": "float" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(1).annotate({ "expected": "a value less than or equal to 1" })), "position": Schema.optionalKey(Schema.Number.annotate({ "description": "The current position of the track in seconds" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "entry": Schema.optionalKey(Schema.Array(Child).annotate({ "description": "The songs currently enqueued in the jukebox" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "jukeboxStatus.", "identifier": "JukeboxPlaylist" })

export type JukeboxControlSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "jukeboxStatus"?: JukeboxStatus, readonly "jukeboxPlaylist"?: JukeboxPlaylist } & { readonly [x: string]: Schema.Json }

export const JukeboxControlSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "jukeboxStatus": Schema.optionalKey(JukeboxStatus), "jukeboxPlaylist": Schema.optionalKey(JukeboxPlaylist) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "JukeboxControlSuccessResponse" })

export type JukeboxControlResponse = { readonly "subsonic-response"?: JukeboxControlSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const JukeboxControlResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([JukeboxControlSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested :\n\n- jukeboxStatus for all actions but get\n- jukeboxPlaylist for get action", "identifier": "JukeboxControlResponse" })

export type SearchResult = { readonly [x: string]: Schema.Json }

export const SearchResult = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" })).annotate({ "description": "searchResult. TODO", "identifier": "SearchResult" })

export type SearchSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "searchResult": SearchResult } & { readonly [x: string]: Schema.Json }

export const SearchSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "searchResult": SearchResult }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "SearchSuccessResponse" })

export type SearchResponse = { readonly "subsonic-response"?: SearchSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const SearchResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([SearchSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `searchResult` element on success.", "identifier": "SearchResponse" })

export type SearchResult2 = { readonly "artist"?: globalThis.ReadonlyArray<Artist>, readonly "album"?: globalThis.ReadonlyArray<Child>, readonly "song"?: globalThis.ReadonlyArray<Child> } & { readonly [x: string]: Schema.Json }

export const SearchResult2 = Schema.StructWithRest(Schema.Struct({ "artist": Schema.optionalKey(Schema.Array(Artist).annotate({ "description": "Starred artists" })), "album": Schema.optionalKey(Schema.Array(Child).annotate({ "description": "Starred albums" })), "song": Schema.optionalKey(Schema.Array(Child).annotate({ "description": "Starred songs" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "searchResult2", "identifier": "SearchResult2" })

export type Search2SuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "searchResult2": SearchResult2 } & { readonly [x: string]: Schema.Json }

export const Search2SuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "searchResult2": SearchResult2 }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "Search2SuccessResponse" })

export type Search2Response = { readonly "subsonic-response"?: Search2SuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const Search2Response = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([Search2SuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `searchResult2` element on success.", "identifier": "Search2Response" })

export type SearchResult3 = { readonly "artist"?: globalThis.ReadonlyArray<ArtistID3>, readonly "album"?: globalThis.ReadonlyArray<AlbumID3>, readonly "song"?: globalThis.ReadonlyArray<Child> } & { readonly [x: string]: Schema.Json }

export const SearchResult3 = Schema.StructWithRest(Schema.Struct({ "artist": Schema.optionalKey(Schema.Array(ArtistID3).annotate({ "description": "Matching artists" })), "album": Schema.optionalKey(Schema.Array(AlbumID3).annotate({ "description": "Matching albums" })), "song": Schema.optionalKey(Schema.Array(Child).annotate({ "description": "Matching songs" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "searchResult3", "identifier": "SearchResult3" })

export type Search3SuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "searchResult3": SearchResult3 } & { readonly [x: string]: Schema.Json }

export const Search3SuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "searchResult3": SearchResult3 }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "Search3SuccessResponse" })

export type Search3Response = { readonly "subsonic-response"?: Search3SuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const Search3Response = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([Search3SuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `searchResult3` element on success.", "identifier": "Search3Response" })

export type StartScanSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "scanStatus": ScanStatus } & { readonly [x: string]: Schema.Json }

export const StartScanSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "scanStatus": ScanStatus }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "StartScanSuccessResponse" })

export type StartScanResponse = { readonly "subsonic-response"?: StartScanSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const StartScanResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([StartScanSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `scanStatus` element on success.", "identifier": "StartScanResponse" })

export type TokenInfo = { readonly "username": string } & { readonly [x: string]: Schema.Json }

export const TokenInfo = Schema.StructWithRest(Schema.Struct({ "username": Schema.String.annotate({ "description": "Username associated with token" }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Information about an API key", "identifier": "TokenInfo" })

export type GetTokenInfoSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "tokenInfo": TokenInfo } & { readonly [x: string]: Schema.Json }

export const GetTokenInfoSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "tokenInfo": TokenInfo }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetTokenInfoSuccessResponse" })

export type GetTokenInfoResponse = { readonly "subsonic-response"?: GetTokenInfoSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetTokenInfoResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetTokenInfoSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested tokenInfo on success, or error 44 on invalid token.", "identifier": "GetTokenInfoResponse" })

export type GetAddChatMessageParams = { readonly "message": string }

export const GetAddChatMessageParams = Schema.Struct({ "message": Schema.String })

export type GetAddChatMessage200 = SubsonicResponse

export const GetAddChatMessage200 = SubsonicResponse

export type PostAddChatMessageRequestFormUrlEncoded = { readonly "message": string } & { readonly [x: string]: Schema.Json }

export const PostAddChatMessageRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "message": Schema.String.annotate({ "description": "The chat message." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostAddChatMessage200 = SubsonicResponse

export const PostAddChatMessage200 = SubsonicResponse

export type ChangePasswordParams = { readonly "username": string, readonly "password": string }

export const ChangePasswordParams = Schema.Struct({ "username": Schema.String, "password": Schema.String })

export type ChangePassword200 = SubsonicResponse

export const ChangePassword200 = SubsonicResponse

export type PostChangePasswordRequestFormUrlEncoded = { readonly "username": string, readonly "password": string } & { readonly [x: string]: Schema.Json }

export const PostChangePasswordRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "username": Schema.String.annotate({ "description": "The name of the user which should change its password." }), "password": Schema.String.annotate({ "description": "The new password of the new user, either in clear text of hex-encoded (see above)." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostChangePassword200 = SubsonicResponse

export const PostChangePassword200 = SubsonicResponse

export type CreateBookmarkParams = { readonly "id": string, readonly "position": number, readonly "comment"?: string }

export const CreateBookmarkParams = Schema.Struct({ "id": Schema.String, "position": Schema.Int, "comment": Schema.optionalKey(Schema.String) })

export type CreateBookmark200 = SubsonicResponse

export const CreateBookmark200 = SubsonicResponse

export type PostCreateBookmarkRequestFormUrlEncoded = { readonly "id": string, readonly "position": number, readonly "comment"?: string } & { readonly [x: string]: Schema.Json }

export const PostCreateBookmarkRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "ID of the media file to bookmark. If a bookmark already exists for this file it will be overwritten." }), "position": Schema.Number.annotate({ "description": "The position (in milliseconds) within the media file." }).check(Schema.isInt().annotate({ "expected": "an integer" })), "comment": Schema.optionalKey(Schema.String.annotate({ "description": "A user-defined comment." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostCreateBookmark200 = SubsonicResponse

export const PostCreateBookmark200 = SubsonicResponse

export type CreateInternetRadioStationParams = { readonly "streamUrl": string, readonly "name": string, readonly "homepageUrl"?: string }

export const CreateInternetRadioStationParams = Schema.Struct({ "streamUrl": Schema.String, "name": Schema.String, "homepageUrl": Schema.optionalKey(Schema.String) })

export type CreateInternetRadioStation200 = SubsonicResponse

export const CreateInternetRadioStation200 = SubsonicResponse

export type PostCreateInternetRadioStationRequestFormUrlEncoded = { readonly "streamUrl": string, readonly "name": string, readonly "homepageUrl"?: string } & { readonly [x: string]: Schema.Json }

export const PostCreateInternetRadioStationRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "streamUrl": Schema.String.annotate({ "description": "The stream URL for the station." }), "name": Schema.String.annotate({ "description": "The station name." }), "homepageUrl": Schema.optionalKey(Schema.String.annotate({ "description": "The home page URL for the station." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostCreateInternetRadioStation200 = SubsonicResponse

export const PostCreateInternetRadioStation200 = SubsonicResponse

export type CreatePlaylistParams = { readonly "playlistId"?: string, readonly "name"?: string, readonly "songId"?: globalThis.ReadonlyArray<string> }

export const CreatePlaylistParams = Schema.Struct({ "playlistId": Schema.optionalKey(Schema.String), "name": Schema.optionalKey(Schema.String), "songId": Schema.optionalKey(Schema.Array(Schema.String)) })

export type CreatePlaylist200 = CreatePlaylistResponse

export const CreatePlaylist200 = CreatePlaylistResponse

export type PostCreatePlaylistRequestFormUrlEncoded = { readonly "playlistId"?: string, readonly "name"?: string, readonly "songId"?: globalThis.ReadonlyArray<string> } & { readonly [x: string]: Schema.Json }

export const PostCreatePlaylistRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "playlistId": Schema.optionalKey(Schema.String.annotate({ "description": "The playlist ID. Required if updating an existing playlist." })), "name": Schema.optionalKey(Schema.String.annotate({ "description": "The human-readable name of the playlist. Required if creating a new playlist." })), "songId": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "ID of a song in the playlist. Use one `songId` parameter for each song in the playlist." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostCreatePlaylist200 = CreatePlaylistResponse

export const PostCreatePlaylist200 = CreatePlaylistResponse

export type CreatePodcastChannelParams = { readonly "url": string }

export const CreatePodcastChannelParams = Schema.Struct({ "url": Schema.String })

export type CreatePodcastChannel200 = SubsonicResponse

export const CreatePodcastChannel200 = SubsonicResponse

export type PostCreatePodcastChannelRequestFormUrlEncoded = { readonly "url": string } & { readonly [x: string]: Schema.Json }

export const PostCreatePodcastChannelRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "url": Schema.String.annotate({ "description": "The URL of the Podcast to add." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostCreatePodcastChannel200 = SubsonicResponse

export const PostCreatePodcastChannel200 = SubsonicResponse

export type CreateShareParams = { readonly "id": globalThis.ReadonlyArray<string>, readonly "description"?: string, readonly "expires"?: number }

export const CreateShareParams = Schema.Struct({ "id": Schema.Array(Schema.String), "description": Schema.optionalKey(Schema.String), "expires": Schema.optionalKey(Schema.Int) })

export type CreateShare200 = CreateSharesResponse

export const CreateShare200 = CreateSharesResponse

export type PostCreateShareRequestFormUrlEncoded = { readonly "id": globalThis.ReadonlyArray<string>, readonly "description"?: string, readonly "expires"?: number } & { readonly [x: string]: Schema.Json }

export const PostCreateShareRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.Array(Schema.String).annotate({ "description": "ID of a song, album or video to share. Use one id parameter for each entry to share." }), "description": Schema.optionalKey(Schema.String.annotate({ "description": "A user-defined description that will be displayed to people visiting the shared media." })), "expires": Schema.optionalKey(Schema.Number.annotate({ "description": "The time at which the share expires. Given as milliseconds since 1970." }).check(Schema.isInt().annotate({ "expected": "an integer" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostCreateShare200 = CreateSharesResponse

export const PostCreateShare200 = CreateSharesResponse

export type CreateUserParams = { readonly "username": string, readonly "password": string, readonly "email": string, readonly "ldapAuthenticated"?: boolean, readonly "adminRole"?: boolean, readonly "settingsRole"?: boolean, readonly "streamRole"?: boolean, readonly "jukeboxRole"?: boolean, readonly "downloadRole"?: boolean, readonly "uploadRole"?: boolean, readonly "playlistRole"?: boolean, readonly "coverArtRole"?: boolean, readonly "commentRole"?: boolean, readonly "podcastRole"?: boolean, readonly "shareRole"?: boolean, readonly "videoConversionRole"?: boolean, readonly "musicFolderId"?: globalThis.ReadonlyArray<string> }

export const CreateUserParams = Schema.Struct({ "username": Schema.String, "password": Schema.String, "email": Schema.String, "ldapAuthenticated": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "adminRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "settingsRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": true })), "streamRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": true })), "jukeboxRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "downloadRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "uploadRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "playlistRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "coverArtRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "commentRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "podcastRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "shareRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "videoConversionRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "musicFolderId": Schema.optionalKey(Schema.Array(Schema.String)) })

export type CreateUser200 = SubsonicResponse

export const CreateUser200 = SubsonicResponse

export type PostCreateUserRequestFormUrlEncoded = { readonly "username": string, readonly "password": string, readonly "email": string, readonly "ldapAuthenticated"?: boolean, readonly "adminRole"?: boolean, readonly "settingsRole"?: boolean, readonly "streamRole"?: boolean, readonly "jukeboxRole"?: boolean, readonly "downloadRole"?: boolean, readonly "uploadRole"?: boolean, readonly "playlistRole"?: boolean, readonly "coverArtRole"?: boolean, readonly "commentRole"?: boolean, readonly "podcastRole"?: boolean, readonly "shareRole"?: boolean, readonly "videoConversionRole"?: boolean, readonly "musicFolderId"?: globalThis.ReadonlyArray<string> } & { readonly [x: string]: Schema.Json }

export const PostCreateUserRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "username": Schema.String.annotate({ "description": "The name of the new user." }), "password": Schema.String.annotate({ "description": "The password of the new user, either in clear text or hex-encoded." }), "email": Schema.String.annotate({ "description": "The email address of the new user." }), "ldapAuthenticated": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is authenticated in LDAP.", "default": false })), "adminRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is administrator.", "default": false })), "settingsRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is allowed to change personal settings and password.", "default": true })), "streamRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is allowed to play files.", "default": true })), "jukeboxRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is allowed to play files in jukebox mode.", "default": false })), "downloadRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is allowed to download files.", "default": false })), "uploadRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is allowed to upload files.", "default": false })), "playlistRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is allowed to create and delete playlists. Since 1.8.0, changing this role has no effect.", "default": false })), "coverArtRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is allowed to change cover art and tags.", "default": false })), "commentRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is allowed to create and edit comments and ratings.", "default": false })), "podcastRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is allowed to administrate Podcasts.", "default": false })), "shareRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "(Since 1.8.0) Whether the user is allowed to share files with anyone.", "default": false })), "videoConversionRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "(Since 1.15.0) Whether the user is allowed to start video conversions.", "default": false })), "musicFolderId": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "(Since 1.12.0) IDs of the music folders the user is allowed access to. Include the parameter once for each folder. Default all folders." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostCreateUser200 = SubsonicResponse

export const PostCreateUser200 = SubsonicResponse

export type DeleteBookmarkParams = { readonly "id": string }

export const DeleteBookmarkParams = Schema.Struct({ "id": Schema.String })

export type DeleteBookmark200 = SubsonicResponse

export const DeleteBookmark200 = SubsonicResponse

export type PostDeleteBookmarkRequestFormUrlEncoded = { readonly "id": string } & { readonly [x: string]: Schema.Json }

export const PostDeleteBookmarkRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "ID of the media file for which to delete the bookmark. Other users’ bookmarks are not affected." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostDeleteBookmark200 = SubsonicResponse

export const PostDeleteBookmark200 = SubsonicResponse

export type DeleteInternetRadioStationParams = { readonly "id": string }

export const DeleteInternetRadioStationParams = Schema.Struct({ "id": Schema.String })

export type DeleteInternetRadioStation200 = SubsonicResponse

export const DeleteInternetRadioStation200 = SubsonicResponse

export type PostDeleteInternetRadioStationRequestFormUrlEncoded = { readonly "id": string } & { readonly [x: string]: Schema.Json }

export const PostDeleteInternetRadioStationRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The ID for the station." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostDeleteInternetRadioStation200 = SubsonicResponse

export const PostDeleteInternetRadioStation200 = SubsonicResponse

export type DeletePlaylistParams = { readonly "id": string }

export const DeletePlaylistParams = Schema.Struct({ "id": Schema.String })

export type DeletePlaylist200 = SubsonicResponse

export const DeletePlaylist200 = SubsonicResponse

export type PostDeletePlaylistRequestFormUrlEncoded = { readonly "id": string } & { readonly [x: string]: Schema.Json }

export const PostDeletePlaylistRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "ID of the playlist to delete, as obtained by `getPlaylists`." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostDeletePlaylist200 = SubsonicResponse

export const PostDeletePlaylist200 = SubsonicResponse

export type DeletePodcastChannelParams = { readonly "id": string }

export const DeletePodcastChannelParams = Schema.Struct({ "id": Schema.String })

export type DeletePodcastChannel200 = SubsonicResponse

export const DeletePodcastChannel200 = SubsonicResponse

export type PostDeletePodcastChannelRequestFormUrlEncoded = { readonly "id": string } & { readonly [x: string]: Schema.Json }

export const PostDeletePodcastChannelRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The ID of the Podcast channel to delete." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostDeletePodcastChannel200 = SubsonicResponse

export const PostDeletePodcastChannel200 = SubsonicResponse

export type DeletePodcastEpisodeParams = { readonly "id": string }

export const DeletePodcastEpisodeParams = Schema.Struct({ "id": Schema.String })

export type DeletePodcastEpisode200 = SubsonicResponse

export const DeletePodcastEpisode200 = SubsonicResponse

export type PostDeletePodcastEpisodeRequestFormUrlEncoded = { readonly "id": string } & { readonly [x: string]: Schema.Json }

export const PostDeletePodcastEpisodeRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The ID of the Podcast episode to delete." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostDeletePodcastEpisode200 = SubsonicResponse

export const PostDeletePodcastEpisode200 = SubsonicResponse

export type DeleteShareParams = { readonly "id": string }

export const DeleteShareParams = Schema.Struct({ "id": Schema.String })

export type DeleteShare200 = SubsonicResponse

export const DeleteShare200 = SubsonicResponse

export type PostDeleteShareRequestFormUrlEncoded = { readonly "id": string } & { readonly [x: string]: Schema.Json }

export const PostDeleteShareRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "ID of the share to delete." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostDeleteShare200 = SubsonicResponse

export const PostDeleteShare200 = SubsonicResponse

export type DeleteUserParams = { readonly "username": string }

export const DeleteUserParams = Schema.Struct({ "username": Schema.String })

export type DeleteUser200 = SubsonicResponse

export const DeleteUser200 = SubsonicResponse

export type PostDeleteUserRequestFormUrlEncoded = { readonly "username": string } & { readonly [x: string]: Schema.Json }

export const PostDeleteUserRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "username": Schema.String.annotate({ "description": "The name of the user to delete." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostDeleteUser200 = SubsonicResponse

export const PostDeleteUser200 = SubsonicResponse

export type DownloadParams = { readonly "id": string }

export const DownloadParams = Schema.Struct({ "id": Schema.String })

export type PostDownloadRequestFormUrlEncoded = { readonly "id": string } & { readonly [x: string]: Schema.Json }

export const PostDownloadRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "A string which uniquely identifies the file to download. Obtained by calls to getMusicDirectory." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type DownloadPodcastEpisodeParams = { readonly "id": string }

export const DownloadPodcastEpisodeParams = Schema.Struct({ "id": Schema.String })

export type DownloadPodcastEpisode200 = SubsonicResponse

export const DownloadPodcastEpisode200 = SubsonicResponse

export type PostDownloadPodcastEpisodeRequestFormUrlEncoded = { readonly "id": string } & { readonly [x: string]: Schema.Json }

export const PostDownloadPodcastEpisodeRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The ID of the Podcast episode to download." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostDownloadPodcastEpisode200 = SubsonicResponse

export const PostDownloadPodcastEpisode200 = SubsonicResponse

export type FindSonicPathParams = { readonly "startSongId": string, readonly "endSongId": string, readonly "count"?: number }

export const FindSonicPathParams = Schema.Struct({ "startSongId": Schema.String, "endSongId": Schema.String, "count": Schema.optionalKey(Schema.Number.annotate({ "default": 25 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" }))) })

export type FindSonicPath200 = FindSonicPathResponse

export const FindSonicPath200 = FindSonicPathResponse

export type PostFindSonicPathRequestFormUrlEncoded = { readonly "startSongId": string, readonly "endSongId": string, readonly "count"?: number } & { readonly [x: string]: Schema.Json }

export const PostFindSonicPathRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "startSongId": Schema.String.annotate({ "description": "The ID of the starting song." }), "endSongId": Schema.String.annotate({ "description": "The ID of the ending/target song." }), "count": Schema.optionalKey(Schema.Number.annotate({ "description": "Maximum number of songs in the path.", "default": 25 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostFindSonicPath200 = FindSonicPathResponse

export const PostFindSonicPath200 = FindSonicPathResponse

export type GetAlbumParams = { readonly "id": string }

export const GetAlbumParams = Schema.Struct({ "id": Schema.String })

export type GetAlbum200 = GetAlbumResponse

export const GetAlbum200 = GetAlbumResponse

export type PostGetAlbumRequestFormUrlEncoded = { readonly "id": string } & { readonly [x: string]: Schema.Json }

export const PostGetAlbumRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The album ID." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetAlbum200 = GetAlbumResponse

export const PostGetAlbum200 = GetAlbumResponse

export type GetAlbumInfoParams = { readonly "id": string }

export const GetAlbumInfoParams = Schema.Struct({ "id": Schema.String })

export type GetAlbumInfo200 = GetAlbumInfoResponse

export const GetAlbumInfo200 = GetAlbumInfoResponse

export type PostGetAlbumInfoRequestFormUrlEncoded = { readonly "id": string } & { readonly [x: string]: Schema.Json }

export const PostGetAlbumInfoRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The album ID or song ID." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetAlbumInfo200 = GetAlbumInfoResponse

export const PostGetAlbumInfo200 = GetAlbumInfoResponse

export type GetAlbumInfo2Params = { readonly "id": string }

export const GetAlbumInfo2Params = Schema.Struct({ "id": Schema.String })

export type GetAlbumInfo2200 = GetAlbumInfoResponse

export const GetAlbumInfo2200 = GetAlbumInfoResponse

export type PostGetAlbumInfo2RequestFormUrlEncoded = { readonly "id": string } & { readonly [x: string]: Schema.Json }

export const PostGetAlbumInfo2RequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The album ID or song ID." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetAlbumInfo2200 = GetAlbumInfoResponse

export const PostGetAlbumInfo2200 = GetAlbumInfoResponse

export type GetAlbumListParams = { readonly "type": AlbumListType, readonly "size"?: number, readonly "offset"?: number, readonly "fromYear"?: number, readonly "toYear"?: number, readonly "genre"?: string, readonly "musicFolderId"?: string }

export const GetAlbumListParams = Schema.Struct({ "type": AlbumListType, "size": Schema.optionalKey(Schema.Number.annotate({ "default": 10 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" })).check(Schema.isLessThanOrEqualTo(500).annotate({ "expected": "a value less than or equal to 500" }))), "offset": Schema.optionalKey(Schema.Number.annotate({ "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "fromYear": Schema.optionalKey(Schema.Int), "toYear": Schema.optionalKey(Schema.Int), "genre": Schema.optionalKey(Schema.String), "musicFolderId": Schema.optionalKey(Schema.String) })

export type GetAlbumList200 = GetAlbumListResponse

export const GetAlbumList200 = GetAlbumListResponse

export type PostGetAlbumListRequestFormUrlEncoded = { readonly "type": AlbumListType, readonly "size"?: number, readonly "offset"?: number, readonly "fromYear"?: number, readonly "toYear"?: number, readonly "genre"?: string, readonly "musicFolderId"?: string } & { readonly [x: string]: Schema.Json }

export const PostGetAlbumListRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "type": AlbumListType, "size": Schema.optionalKey(Schema.Number.annotate({ "description": "The number of albums to return. Max 500.", "default": 10 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" })).check(Schema.isLessThanOrEqualTo(500).annotate({ "expected": "a value less than or equal to 500" }))), "offset": Schema.optionalKey(Schema.Number.annotate({ "description": "The list offset. Useful if you for example want to page through the list of newest albums.", "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "fromYear": Schema.optionalKey(Schema.Number.annotate({ "description": "Required if `type=='byYear'`. The first year in the range. If `fromYear` > `toYear` a reverse chronological list is returned." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "toYear": Schema.optionalKey(Schema.Number.annotate({ "description": "Required if `type=='byYear'`. The last year in the range." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "genre": Schema.optionalKey(Schema.String.annotate({ "description": "Required if `type=='byGenre'`. The name of the genre, e.g., “Rock”." })), "musicFolderId": Schema.optionalKey(Schema.String.annotate({ "description": "(Since 1.11.0) Only return albums in the music folder with the given ID. See `getMusicFolders`." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetAlbumList200 = GetAlbumListResponse

export const PostGetAlbumList200 = GetAlbumListResponse

export type GetAlbumList2Params = { readonly "type": AlbumListType, readonly "size"?: number, readonly "offset"?: number, readonly "fromYear"?: number, readonly "toYear"?: number, readonly "genre"?: string, readonly "musicFolderId"?: string }

export const GetAlbumList2Params = Schema.Struct({ "type": AlbumListType, "size": Schema.optionalKey(Schema.Number.annotate({ "default": 10 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" })).check(Schema.isLessThanOrEqualTo(500).annotate({ "expected": "a value less than or equal to 500" }))), "offset": Schema.optionalKey(Schema.Number.annotate({ "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "fromYear": Schema.optionalKey(Schema.Int), "toYear": Schema.optionalKey(Schema.Int), "genre": Schema.optionalKey(Schema.String), "musicFolderId": Schema.optionalKey(Schema.String) })

export type GetAlbumList2200 = GetAlbumList2Response

export const GetAlbumList2200 = GetAlbumList2Response

export type PostGetAlbumList2RequestFormUrlEncoded = { readonly "type": AlbumListType, readonly "size"?: number, readonly "offset"?: number, readonly "fromYear"?: number, readonly "toYear"?: number, readonly "genre"?: string, readonly "musicFolderId"?: string } & { readonly [x: string]: Schema.Json }

export const PostGetAlbumList2RequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "type": AlbumListType, "size": Schema.optionalKey(Schema.Number.annotate({ "description": "The number of albums to return. Max 500.", "default": 10 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" })).check(Schema.isLessThanOrEqualTo(500).annotate({ "expected": "a value less than or equal to 500" }))), "offset": Schema.optionalKey(Schema.Number.annotate({ "description": "The list offset. Useful if you for example want to page through the list of newest albums.", "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "fromYear": Schema.optionalKey(Schema.Number.annotate({ "description": "Required if `type=='byYear'`. The first year in the range. If `fromYear` > `toYear` a reverse chronological list is returned." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "toYear": Schema.optionalKey(Schema.Number.annotate({ "description": "Required if `type=='byYear'`. The last year in the range." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "genre": Schema.optionalKey(Schema.String.annotate({ "description": "Required if `type=='byGenre'`. The name of the genre, e.g., “Rock”." })), "musicFolderId": Schema.optionalKey(Schema.String.annotate({ "description": "(Since 1.11.0) Only return albums in the music folder with the given ID. See `getMusicFolders`." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetAlbumList2200 = GetAlbumList2Response

export const PostGetAlbumList2200 = GetAlbumList2Response

export type GetArtistParams = { readonly "id": string }

export const GetArtistParams = Schema.Struct({ "id": Schema.String })

export type GetArtist200 = GetArtistResponse

export const GetArtist200 = GetArtistResponse

export type PostGetArtistRequestFormUrlEncoded = { readonly "id": string } & { readonly [x: string]: Schema.Json }

export const PostGetArtistRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The artist ID." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetArtist200 = GetArtistResponse

export const PostGetArtist200 = GetArtistResponse

export type GetArtistInfoParams = { readonly "id": string, readonly "count"?: number, readonly "includeNotPresent"?: boolean }

export const GetArtistInfoParams = Schema.Struct({ "id": Schema.String, "count": Schema.optionalKey(Schema.Number.annotate({ "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "includeNotPresent": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })) })

export type GetArtistInfo200 = GetArtistInfoResponse

export const GetArtistInfo200 = GetArtistInfoResponse

export type PostGetArtistInfoRequestFormUrlEncoded = { readonly "id": string, readonly "count"?: number, readonly "includeNotPresent"?: boolean } & { readonly [x: string]: Schema.Json }

export const PostGetArtistInfoRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The artist, album or song ID." }), "count": Schema.optionalKey(Schema.Number.annotate({ "description": "Max number of similar artists to return.", "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "includeNotPresent": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether to return artists that are not present in the media library.", "default": false })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetArtistInfo200 = GetArtistInfoResponse

export const PostGetArtistInfo200 = GetArtistInfoResponse

export type GetArtistInfo2Params = { readonly "id": string, readonly "count"?: number, readonly "includeNotPresent"?: boolean }

export const GetArtistInfo2Params = Schema.Struct({ "id": Schema.String, "count": Schema.optionalKey(Schema.Number.annotate({ "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "includeNotPresent": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })) })

export type GetArtistInfo2200 = GetArtistInfo2Response

export const GetArtistInfo2200 = GetArtistInfo2Response

export type PostGetArtistInfo2RequestFormUrlEncoded = { readonly "id": string, readonly "count"?: number, readonly "includeNotPresent"?: boolean } & { readonly [x: string]: Schema.Json }

export const PostGetArtistInfo2RequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The artist, album or song ID." }), "count": Schema.optionalKey(Schema.Number.annotate({ "description": "Max number of similar artists to return.", "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "includeNotPresent": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether to return artists that are not present in the media library.", "default": false })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetArtistInfo2200 = GetArtistInfo2Response

export const PostGetArtistInfo2200 = GetArtistInfo2Response

export type GetArtistsParams = { readonly "musicFolderId"?: string }

export const GetArtistsParams = Schema.Struct({ "musicFolderId": Schema.optionalKey(Schema.String) })

export type GetArtists200 = GetArtistsResponse

export const GetArtists200 = GetArtistsResponse

export type PostGetArtistsRequestFormUrlEncoded = { readonly "musicFolderId"?: string } & { readonly [x: string]: Schema.Json }

export const PostGetArtistsRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "musicFolderId": Schema.optionalKey(Schema.String.annotate({ "description": "If specified, only return artists in the music folder with the given ID. See `getMusicFolders`." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetArtists200 = GetArtistsResponse

export const PostGetArtists200 = GetArtistsResponse

export type GetAvatarParams = { readonly "username": string }

export const GetAvatarParams = Schema.Struct({ "username": Schema.String })

export type PostGetAvatarRequestFormUrlEncoded = { readonly "username": string } & { readonly [x: string]: Schema.Json }

export const PostGetAvatarRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "username": Schema.String.annotate({ "description": "The username for which to retrieve the avatar." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type GetBookmarks200 = GetBookmarksResponse

export const GetBookmarks200 = GetBookmarksResponse

export type PostGetBookmarksRequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostGetBookmarksRequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostGetBookmarks200 = GetBookmarksResponse

export const PostGetBookmarks200 = GetBookmarksResponse

export type GetCaptionsParams = { readonly "id": string, readonly "format"?: "srt" | "vtt" }

export const GetCaptionsParams = Schema.Struct({ "id": Schema.String, "format": Schema.optionalKey(Schema.Literals(["srt", "vtt"])) })

export type PostGetCaptionsRequestFormUrlEncoded = { readonly "id": string, readonly "format"?: "srt" | "vtt" } & { readonly [x: string]: Schema.Json }

export const PostGetCaptionsRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The ID of the video." }), "format": Schema.optionalKey(Schema.Literals(["srt", "vtt"]).annotate({ "description": "Preferred captions format (“srt” or “vtt”)." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type GetChatMessages200 = GetChatMessagesResponse

export const GetChatMessages200 = GetChatMessagesResponse

export type PostGetChatMessagesRequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostGetChatMessagesRequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostGetChatMessages200 = GetChatMessagesResponse

export const PostGetChatMessages200 = GetChatMessagesResponse

export type GetCoverArtParams = { readonly "id": string, readonly "size"?: number }

export const GetCoverArtParams = Schema.Struct({ "id": Schema.String, "size": Schema.optionalKey(Schema.Int) })

export type PostGetCoverArtRequestFormUrlEncoded = { readonly "id": string, readonly "size"?: number } & { readonly [x: string]: Schema.Json }

export const PostGetCoverArtRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The coverArt ID. Returned by most entities likes `Child` or `AlbumID3`" }), "size": Schema.optionalKey(Schema.Number.annotate({ "description": "If specified, scale image to this size." }).check(Schema.isInt().annotate({ "expected": "an integer" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type GetGenres200 = GetGenresResponse

export const GetGenres200 = GetGenresResponse

export type PostGetGenresRequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostGetGenresRequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostGetGenres200 = GetGenresResponse

export const PostGetGenres200 = GetGenresResponse

export type GetIndexesParams = { readonly "musicFolderId"?: string, readonly "ifModifiedSince"?: number }

export const GetIndexesParams = Schema.Struct({ "musicFolderId": Schema.optionalKey(Schema.String), "ifModifiedSince": Schema.optionalKey(Schema.Int) })

export type GetIndexes200 = GetIndexesResponse

export const GetIndexes200 = GetIndexesResponse

export type PostGetIndexesRequestFormUrlEncoded = { readonly "musicFolderId"?: string, readonly "ifModifiedSince"?: number } & { readonly [x: string]: Schema.Json }

export const PostGetIndexesRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "musicFolderId": Schema.optionalKey(Schema.String.annotate({ "description": "If specified, only return artists in the music folder with the given ID. See `getMusicFolders`." })), "ifModifiedSince": Schema.optionalKey(Schema.Number.annotate({ "description": "If specified, only return a result if the artist collection has changed since the given time (in milliseconds since 1 Jan 1970)." }).check(Schema.isInt().annotate({ "expected": "an integer" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetIndexes200 = GetIndexesResponse

export const PostGetIndexes200 = GetIndexesResponse

export type GetInternetRadioStations200 = GetInternetRadioStationsResponse

export const GetInternetRadioStations200 = GetInternetRadioStationsResponse

export type PostGetInternetRadioStationsRequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostGetInternetRadioStationsRequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostGetInternetRadioStations200 = GetInternetRadioStationsResponse

export const PostGetInternetRadioStations200 = GetInternetRadioStationsResponse

export type GetLicense200 = GetLicenseResponse

export const GetLicense200 = GetLicenseResponse

export type PostGetLicenseRequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostGetLicenseRequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostGetLicense200 = GetLicenseResponse

export const PostGetLicense200 = GetLicenseResponse

export type GetLyricsParams = { readonly "artist"?: string, readonly "title"?: string }

export const GetLyricsParams = Schema.Struct({ "artist": Schema.optionalKey(Schema.String), "title": Schema.optionalKey(Schema.String) })

export type GetLyrics200 = GetLyricsResponse

export const GetLyrics200 = GetLyricsResponse

export type PostGetLyricsRequestFormUrlEncoded = { readonly "artist"?: string, readonly "title"?: string } & { readonly [x: string]: Schema.Json }

export const PostGetLyricsRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "artist": Schema.optionalKey(Schema.String.annotate({ "description": "The artist name." })), "title": Schema.optionalKey(Schema.String.annotate({ "description": "The song title." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetLyrics200 = GetLyricsResponse

export const PostGetLyrics200 = GetLyricsResponse

export type GetLyricsBySongIdParams = { readonly "id": string, readonly "enhanced"?: boolean }

export const GetLyricsBySongIdParams = Schema.Struct({ "id": Schema.String, "enhanced": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })) })

export type GetLyricsBySongId200 = GetLyricsBySongIdResponse

export const GetLyricsBySongId200 = GetLyricsBySongIdResponse

export type PostGetLyricsBySongIdRequestFormUrlEncoded = { readonly "id": string, readonly "enhanced"?: boolean } & { readonly [x: string]: Schema.Json }

export const PostGetLyricsBySongIdRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The track ID." }), "enhanced": Schema.optionalKey(Schema.Boolean.annotate({ "description": "When true, the response includes cueLine arrays with word/syllable-level timing data, required cue byteStart and byteEnd offsets into cueLine.value, and non-main kind tracks (translations, pronunciations). When false or omitted, only kind=main entries are returned with no cueLine data.", "default": false })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetLyricsBySongId200 = GetLyricsBySongIdResponse

export const PostGetLyricsBySongId200 = GetLyricsBySongIdResponse

export type GetMusicDirectoryParams = { readonly "id": string }

export const GetMusicDirectoryParams = Schema.Struct({ "id": Schema.String })

export type GetMusicDirectory200 = GetMusicDirectoryResponse

export const GetMusicDirectory200 = GetMusicDirectoryResponse

export type PostGetMusicDirectoryRequestFormUrlEncoded = { readonly "id": string } & { readonly [x: string]: Schema.Json }

export const PostGetMusicDirectoryRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "A string which uniquely identifies the music folder. Obtained by calls to `getIndexes` or `getMusicDirectory`." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetMusicDirectory200 = GetMusicDirectoryResponse

export const PostGetMusicDirectory200 = GetMusicDirectoryResponse

export type GetMusicFolders200 = GetMusicFoldersResponse

export const GetMusicFolders200 = GetMusicFoldersResponse

export type PostGetMusicFoldersRequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostGetMusicFoldersRequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostGetMusicFolders200 = GetMusicFoldersResponse

export const PostGetMusicFolders200 = GetMusicFoldersResponse

export type GetNewestPodcastsParams = { readonly "count"?: number }

export const GetNewestPodcastsParams = Schema.Struct({ "count": Schema.optionalKey(Schema.Number.annotate({ "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" }))) })

export type GetNewestPodcasts200 = GetNewestPodcastsResponse

export const GetNewestPodcasts200 = GetNewestPodcastsResponse

export type PostGetNewestPodcastsRequestFormUrlEncoded = { readonly "count"?: number } & { readonly [x: string]: Schema.Json }

export const PostGetNewestPodcastsRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "count": Schema.optionalKey(Schema.Number.annotate({ "description": "The maximum number of episodes to return.", "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetNewestPodcasts200 = GetNewestPodcastsResponse

export const PostGetNewestPodcasts200 = GetNewestPodcastsResponse

export type GetNowPlaying200 = GetNowPlayingResponse

export const GetNowPlaying200 = GetNowPlayingResponse

export type PostGetNowPlayingRequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostGetNowPlayingRequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostGetNowPlaying200 = GetNowPlayingResponse

export const PostGetNowPlaying200 = GetNowPlayingResponse

export type GetOpenSubsonicExtensions200 = GetOpenSubsonicExtensionsResponse

export const GetOpenSubsonicExtensions200 = GetOpenSubsonicExtensionsResponse

export type PostGetOpenSubsonicExtensionsRequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostGetOpenSubsonicExtensionsRequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostGetOpenSubsonicExtensions200 = GetOpenSubsonicExtensionsResponse

export const PostGetOpenSubsonicExtensions200 = GetOpenSubsonicExtensionsResponse

export type GetPlaylistParams = { readonly "id": string }

export const GetPlaylistParams = Schema.Struct({ "id": Schema.String })

export type GetPlaylist200 = GetPlaylistResponse

export const GetPlaylist200 = GetPlaylistResponse

export type PostGetPlaylistRequestFormUrlEncoded = { readonly "id": string } & { readonly [x: string]: Schema.Json }

export const PostGetPlaylistRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "ID of the playlist to return, as obtained by `getPlaylists`." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetPlaylist200 = GetPlaylistResponse

export const PostGetPlaylist200 = GetPlaylistResponse

export type GetPlaylistsParams = { readonly "username"?: string }

export const GetPlaylistsParams = Schema.Struct({ "username": Schema.optionalKey(Schema.String) })

export type GetPlaylists200 = GetPlaylistsResponse

export const GetPlaylists200 = GetPlaylistsResponse

export type PostGetPlaylistsRequestFormUrlEncoded = { readonly "username"?: string } & { readonly [x: string]: Schema.Json }

export const PostGetPlaylistsRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "username": Schema.optionalKey(Schema.String.annotate({ "description": "(Since 1.8.0) If specified, return playlists for this user rather than for the authenticated user. The authenticated user must have admin role if this parameter is used." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetPlaylists200 = GetPlaylistsResponse

export const PostGetPlaylists200 = GetPlaylistsResponse

export type GetPlayQueue200 = GetPlayQueueResponse

export const GetPlayQueue200 = GetPlayQueueResponse

export type PostGetPlayQueueRequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostGetPlayQueueRequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostGetPlayQueue200 = GetPlayQueueResponse

export const PostGetPlayQueue200 = GetPlayQueueResponse

export type GetPlayQueueByIndex200 = GetPlayQueueByIndexResponse

export const GetPlayQueueByIndex200 = GetPlayQueueByIndexResponse

export type PostGetPlayQueueByIndexRequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostGetPlayQueueByIndexRequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostGetPlayQueueByIndex200 = GetPlayQueueByIndexResponse

export const PostGetPlayQueueByIndex200 = GetPlayQueueByIndexResponse

export type GetTranscodeDecisionParams = { readonly "mediaId": string, readonly "mediaType": "song" | "podcast" }

export const GetTranscodeDecisionParams = Schema.Struct({ "mediaId": Schema.String, "mediaType": Schema.Literals(["song", "podcast"]) })

export type GetTranscodeDecisionRequestJson = ClientInfo

export const GetTranscodeDecisionRequestJson = ClientInfo

export type GetTranscodeDecision200 = { readonly "transcodeDecision"?: TranscodeDecision } & { readonly [x: string]: Schema.Json }

export const GetTranscodeDecision200 = Schema.StructWithRest(Schema.Struct({ "transcodeDecision": Schema.optionalKey(TranscodeDecision) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type GetTranscodeStreamParams = { readonly "mediaId": string, readonly "mediaType": "song" | "podcast", readonly "offset"?: number, readonly "transcodeParams": string }

export const GetTranscodeStreamParams = Schema.Struct({ "mediaId": Schema.String, "mediaType": Schema.Literals(["song", "podcast"]), "offset": Schema.optionalKey(Schema.Number.annotate({ "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "transcodeParams": Schema.String })

export type GetPodcastEpisodeParams = { readonly "id": string }

export const GetPodcastEpisodeParams = Schema.Struct({ "id": Schema.String })

export type GetPodcastEpisode200 = GetPodcastEpisodeResponse

export const GetPodcastEpisode200 = GetPodcastEpisodeResponse

export type PostGetPodcastEpisodeRequestFormUrlEncoded = { readonly "id": string } & { readonly [x: string]: Schema.Json }

export const PostGetPodcastEpisodeRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The podcast episode ID." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetPodcastEpisode200 = GetPodcastEpisodeResponse

export const PostGetPodcastEpisode200 = GetPodcastEpisodeResponse

export type GetPodcastsParams = { readonly "id"?: string, readonly "includeEpisodes"?: boolean }

export const GetPodcastsParams = Schema.Struct({ "id": Schema.optionalKey(Schema.String), "includeEpisodes": Schema.optionalKey(Schema.Boolean.annotate({ "default": true })) })

export type GetPodcasts200 = GetPodcastsResponse

export const GetPodcasts200 = GetPodcastsResponse

export type PostGetPodcastsRequestFormUrlEncoded = { readonly "id"?: string, readonly "includeEpisodes"?: boolean } & { readonly [x: string]: Schema.Json }

export const PostGetPodcastsRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.optionalKey(Schema.String.annotate({ "description": "(Since 1.9.0) If specified, only return the Podcast channel with this ID." })), "includeEpisodes": Schema.optionalKey(Schema.Boolean.annotate({ "description": "(Since 1.9.0) Whether to include Podcast episodes in the returned result.", "default": true })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetPodcasts200 = GetPodcastsResponse

export const PostGetPodcasts200 = GetPodcastsResponse

export type GetRandomSongsParams = { readonly "size"?: number, readonly "genre"?: string, readonly "fromYear"?: number, readonly "toYear"?: number, readonly "musicFolderId"?: string }

export const GetRandomSongsParams = Schema.Struct({ "size": Schema.optionalKey(Schema.Number.annotate({ "default": 10 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(500).annotate({ "expected": "a value less than or equal to 500" }))), "genre": Schema.optionalKey(Schema.String), "fromYear": Schema.optionalKey(Schema.Int), "toYear": Schema.optionalKey(Schema.Int), "musicFolderId": Schema.optionalKey(Schema.String) })

export type GetRandomSongs200 = GetRandomSongsResponse

export const GetRandomSongs200 = GetRandomSongsResponse

export type PostGetRandomSongsRequestFormUrlEncoded = { readonly "size"?: number, readonly "genre"?: string, readonly "fromYear"?: number, readonly "toYear"?: number, readonly "musicFolderId"?: string } & { readonly [x: string]: Schema.Json }

export const PostGetRandomSongsRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "size": Schema.optionalKey(Schema.Number.annotate({ "description": "The maximum number of songs to return. Max 500.", "default": 10 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(500).annotate({ "expected": "a value less than or equal to 500" }))), "genre": Schema.optionalKey(Schema.String.annotate({ "description": "Only returns songs belonging to this genre." })), "fromYear": Schema.optionalKey(Schema.Number.annotate({ "description": "(Since 1.9.0) Only return songs from this year or later." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "toYear": Schema.optionalKey(Schema.Number.annotate({ "description": "Only return songs published before or in this year." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "musicFolderId": Schema.optionalKey(Schema.String.annotate({ "description": "Only return songs in the music folder with the given ID. See `getMusicFolders`." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetRandomSongs200 = GetRandomSongsResponse

export const PostGetRandomSongs200 = GetRandomSongsResponse

export type GetScanStatus200 = GetScanStatusResponse

export const GetScanStatus200 = GetScanStatusResponse

export type PostGetScanStatusRequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostGetScanStatusRequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostGetScanStatus200 = GetScanStatusResponse

export const PostGetScanStatus200 = GetScanStatusResponse

export type GetShares200 = GetSharesResponse

export const GetShares200 = GetSharesResponse

export type PostGetSharesRequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostGetSharesRequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostGetShares200 = GetSharesResponse

export const PostGetShares200 = GetSharesResponse

export type GetSimilarSongsParams = { readonly "id": string, readonly "count"?: number }

export const GetSimilarSongsParams = Schema.Struct({ "id": Schema.String, "count": Schema.optionalKey(Schema.Number.annotate({ "default": 50 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))) })

export type GetSimilarSongs200 = GetSimilarSongsResponse

export const GetSimilarSongs200 = GetSimilarSongsResponse

export type PostGetSimilarSongsRequestFormUrlEncoded = { readonly "id": string, readonly "count"?: number } & { readonly [x: string]: Schema.Json }

export const PostGetSimilarSongsRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The artist, album or song ID." }), "count": Schema.optionalKey(Schema.Number.annotate({ "description": "Max number of songs to return.", "default": 50 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetSimilarSongs200 = GetSimilarSongsResponse

export const PostGetSimilarSongs200 = GetSimilarSongsResponse

export type GetSimilarSongs2Params = { readonly "id": string, readonly "count"?: number }

export const GetSimilarSongs2Params = Schema.Struct({ "id": Schema.String, "count": Schema.optionalKey(Schema.Number.annotate({ "default": 50 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))) })

export type GetSimilarSongs2200 = GetSimilarSongs2Response

export const GetSimilarSongs2200 = GetSimilarSongs2Response

export type PostGetSimilarSongs2RequestFormUrlEncoded = { readonly "id": string, readonly "count"?: number } & { readonly [x: string]: Schema.Json }

export const PostGetSimilarSongs2RequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The artist, album or song ID." }), "count": Schema.optionalKey(Schema.Number.annotate({ "description": "Max number of songs to return.", "default": 50 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetSimilarSongs2200 = GetSimilarSongs2Response

export const PostGetSimilarSongs2200 = GetSimilarSongs2Response

export type GetSonicSimilarTracksParams = { readonly "id": string, readonly "count"?: number }

export const GetSonicSimilarTracksParams = Schema.Struct({ "id": Schema.String, "count": Schema.optionalKey(Schema.Number.annotate({ "default": 10 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))) })

export type GetSonicSimilarTracks200 = GetSonicSimilarTracksResponse

export const GetSonicSimilarTracks200 = GetSonicSimilarTracksResponse

export type PostGetSonicSimilarTracksRequestFormUrlEncoded = { readonly "id": string, readonly "count"?: number } & { readonly [x: string]: Schema.Json }

export const PostGetSonicSimilarTracksRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The ID of the song." }), "count": Schema.optionalKey(Schema.Number.annotate({ "description": "Max number of similar tracks to return.", "default": 10 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetSonicSimilarTracks200 = GetSonicSimilarTracksResponse

export const PostGetSonicSimilarTracks200 = GetSonicSimilarTracksResponse

export type GetSongParams = { readonly "id": string }

export const GetSongParams = Schema.Struct({ "id": Schema.String })

export type GetSong200 = GetSongResponse

export const GetSong200 = GetSongResponse

export type PostGetSongRequestFormUrlEncoded = { readonly "id": string } & { readonly [x: string]: Schema.Json }

export const PostGetSongRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The song ID." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetSong200 = GetSongResponse

export const PostGetSong200 = GetSongResponse

export type GetSongsByGenreParams = { readonly "genre": string, readonly "count"?: number, readonly "offset"?: number, readonly "musicFolderId"?: string }

export const GetSongsByGenreParams = Schema.Struct({ "genre": Schema.String, "count": Schema.optionalKey(Schema.Number.annotate({ "default": 10 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(500).annotate({ "expected": "a value less than or equal to 500" }))), "offset": Schema.optionalKey(Schema.Number.annotate({ "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "musicFolderId": Schema.optionalKey(Schema.String) })

export type GetSongsByGenre200 = GetSongsByGenreResponse

export const GetSongsByGenre200 = GetSongsByGenreResponse

export type PostGetSongsByGenreRequestFormUrlEncoded = { readonly "genre": string, readonly "count"?: number, readonly "offset"?: number, readonly "musicFolderId"?: string } & { readonly [x: string]: Schema.Json }

export const PostGetSongsByGenreRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "genre": Schema.String.annotate({ "description": "The genre, as returned by `getGenres`." }), "count": Schema.optionalKey(Schema.Number.annotate({ "description": "The maximum number of songs to return. Max 500.", "default": 10 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(500).annotate({ "expected": "a value less than or equal to 500" }))), "offset": Schema.optionalKey(Schema.Number.annotate({ "description": "The offset. Useful if you want to page through the songs in a genre.", "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "musicFolderId": Schema.optionalKey(Schema.String.annotate({ "description": "(Since 1.12.0) Only return albums in the music folder with the given ID. See `getMusicFolders`." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetSongsByGenre200 = GetSongsByGenreResponse

export const PostGetSongsByGenre200 = GetSongsByGenreResponse

export type GetStarredParams = { readonly "musicFolderId"?: string }

export const GetStarredParams = Schema.Struct({ "musicFolderId": Schema.optionalKey(Schema.String) })

export type GetStarred200 = GetStarredResponse

export const GetStarred200 = GetStarredResponse

export type PostGetStarredRequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostGetStarredRequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostGetStarred200 = GetStarredResponse

export const PostGetStarred200 = GetStarredResponse

export type GetStarred2Params = { readonly "musicFolderId"?: string }

export const GetStarred2Params = Schema.Struct({ "musicFolderId": Schema.optionalKey(Schema.String) })

export type GetStarred2200 = GetStarred2Response

export const GetStarred2200 = GetStarred2Response

export type PostGetStarred2RequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostGetStarred2RequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostGetStarred2200 = GetStarred2Response

export const PostGetStarred2200 = GetStarred2Response

export type GetTopSongsParams = { readonly "artist"?: string, readonly "id"?: string, readonly "count"?: number }

export const GetTopSongsParams = Schema.Struct({ "artist": Schema.optionalKey(Schema.String), "id": Schema.optionalKey(Schema.String), "count": Schema.optionalKey(Schema.Number.annotate({ "default": 50 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))) })

export type GetTopSongs200 = GetTopSongsResponse

export const GetTopSongs200 = GetTopSongsResponse

export type PostGetTopSongsRequestFormUrlEncoded = { readonly "artist"?: string, readonly "id"?: string, readonly "count"?: number } & { readonly [x: string]: Schema.Json }

export const PostGetTopSongsRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "artist": Schema.optionalKey(Schema.String.annotate({ "description": "The artist name. Required unless the artist `id` is provided (see the `topSongsByArtistId` extension)." })), "id": Schema.optionalKey(Schema.String.annotate({ "description": "The artist ID. Requires OpenSubsonic extension `topSongsByArtistId`. Takes precedence over `artist` when both are provided." })), "count": Schema.optionalKey(Schema.Number.annotate({ "description": "The maximum number of songs to return.", "default": 50 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetTopSongs200 = GetTopSongsResponse

export const PostGetTopSongs200 = GetTopSongsResponse

export type GetUserParams = { readonly "username": string }

export const GetUserParams = Schema.Struct({ "username": Schema.String })

export type GetUser200 = GetUserResponse

export const GetUser200 = GetUserResponse

export type PostGetUserRequestFormUrlEncoded = { readonly "username": string } & { readonly [x: string]: Schema.Json }

export const PostGetUserRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "username": Schema.String.annotate({ "description": "The name of the user to retrieve. You can only retrieve your own user unless you have admin privileges." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetUser200 = GetUserResponse

export const PostGetUser200 = GetUserResponse

export type GetUsers200 = GetUsersResponse

export const GetUsers200 = GetUsersResponse

export type PostGetUsersRequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostGetUsersRequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostGetUsers200 = GetUsersResponse

export const PostGetUsers200 = GetUsersResponse

export type GetVideoInfoParams = { readonly "id": string }

export const GetVideoInfoParams = Schema.Struct({ "id": Schema.String })

export type GetVideoInfo200 = GetVideoInfoResponse

export const GetVideoInfo200 = GetVideoInfoResponse

export type PostGetVideoInfoRequestFormUrlEncoded = { readonly "id": string } & { readonly [x: string]: Schema.Json }

export const PostGetVideoInfoRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The video ID." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetVideoInfo200 = GetVideoInfoResponse

export const PostGetVideoInfo200 = GetVideoInfoResponse

export type GetVideos200 = GetVideosResponse

export const GetVideos200 = GetVideosResponse

export type PostGetVideosRequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostGetVideosRequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostGetVideos200 = GetVideosResponse

export const PostGetVideos200 = GetVideosResponse

export type HlsM3U8Params = { readonly "id": string, readonly "bitRate"?: number, readonly "audioTrack"?: string }

export const HlsM3U8Params = Schema.Struct({ "id": Schema.String, "bitRate": Schema.optionalKey(Schema.Int), "audioTrack": Schema.optionalKey(Schema.String) })

export type PostHlsM3U8RequestFormUrlEncoded = { readonly "id": string, readonly "bitRate"?: number, readonly "audioTrack"?: string } & { readonly [x: string]: Schema.Json }

export const PostHlsM3U8RequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "A string which uniquely identifies the media file to stream." }), "bitRate": Schema.optionalKey(Schema.Number.annotate({ "description": "If specified, the server will attempt to limit the bitrate to this value, in kilobits per second. If set to zero, no limit is imposed." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "audioTrack": Schema.optionalKey(Schema.String.annotate({ "description": "The ID of the audio track to use. See `getVideoInfo` for how to get the list of available audio tracks for a video." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type JukeboxControlParams = { readonly "action": JukeboxAction, readonly "index"?: number, readonly "offset"?: number, readonly "id"?: globalThis.ReadonlyArray<string>, readonly "gain"?: number }

export const JukeboxControlParams = Schema.Struct({ "action": JukeboxAction, "index": Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "offset": Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "id": Schema.optionalKey(Schema.Array(Schema.String)), "gain": Schema.optionalKey(Schema.Number.annotate({ "format": "float" }).check(Schema.isFinite().annotate({ "expected": "a finite number" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(1).annotate({ "expected": "a value less than or equal to 1" }))) })

export type JukeboxControl200 = JukeboxControlResponse

export const JukeboxControl200 = JukeboxControlResponse

export type PostJukeboxControlRequestFormUrlEncoded = { readonly "action": "get" | "status" | "start" | "stop" | "clear" | "shuffle" } & { readonly [x: string]: Schema.Json } | { readonly "action": "remove", readonly "index": number } & { readonly [x: string]: Schema.Json } | { readonly "action": "skip", readonly "index": number, readonly "offset"?: number } & { readonly [x: string]: Schema.Json } | { readonly "action": "add", readonly "id": globalThis.ReadonlyArray<string> } & { readonly [x: string]: Schema.Json } | { readonly "action": "set", readonly "id": globalThis.ReadonlyArray<string> } & { readonly [x: string]: Schema.Json } | { readonly "action": "setGain", readonly "gain": number } & { readonly [x: string]: Schema.Json }

export const PostJukeboxControlRequestFormUrlEncoded = Schema.Union([Schema.StructWithRest(Schema.Struct({ "action": Schema.Literals(["get", "status", "start", "stop", "clear", "shuffle"]).annotate({ "description": "The operation to perform. Must be one of: get, status (since 1.7.0), set (since 1.7.0), start, stop, skip, add, clear, remove, shuffle, setGain" }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]), Schema.StructWithRest(Schema.Struct({ "action": Schema.Literal("remove").annotate({ "description": "'remove' action." }), "index": Schema.Number.annotate({ "description": "Zero-based index of the song to remove." }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]), Schema.StructWithRest(Schema.Struct({ "action": Schema.Literal("skip").annotate({ "description": "'skip' action." }), "index": Schema.Number.annotate({ "description": "Zero-based index of the song to skip." }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })), "offset": Schema.optionalKey(Schema.Number.annotate({ "description": "(Since 1.7.0) Used by `skip`. Start playing this many seconds into the track." }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]), Schema.StructWithRest(Schema.Struct({ "action": Schema.Literal("add").annotate({ "description": "'add' action." }), "id": Schema.Array(Schema.String).annotate({ "description": "ID of song to add to the jukebox playlist. Use multiple id parameters to add many songs in the same request. (set is similar to a clear followed by an add, but will not change the currently playing track.)" }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]), Schema.StructWithRest(Schema.Struct({ "action": Schema.Literal("set").annotate({ "description": "'set' action." }), "id": Schema.Array(Schema.String).annotate({ "description": "ID of song to add to the jukebox playlist. Use multiple id parameters to add many songs in the same request. (set is similar to a clear followed by an add, but will not change the currently playing track.)" }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]), Schema.StructWithRest(Schema.Struct({ "action": Schema.Literal("setGain").annotate({ "description": "'setGain' action." }), "gain": Schema.Number.annotate({ "description": "Used by `setGain` to control the playback volume. A float value between 0.0 and 1.0.", "format": "float" }).check(Schema.isFinite().annotate({ "expected": "a finite number" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(1).annotate({ "expected": "a value less than or equal to 1" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])], { mode: "oneOf" })

export type PostJukeboxControl200 = JukeboxControlResponse

export const PostJukeboxControl200 = JukeboxControlResponse

export type Ping200 = SubsonicResponse

export const Ping200 = SubsonicResponse

export type PostPingRequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostPingRequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostPing200 = SubsonicResponse

export const PostPing200 = SubsonicResponse

export type RefreshPodcasts200 = SubsonicResponse

export const RefreshPodcasts200 = SubsonicResponse

export type PostRefreshPodcastsRequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostRefreshPodcastsRequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostRefreshPodcasts200 = SubsonicResponse

export const PostRefreshPodcasts200 = SubsonicResponse

export type ReportPlaybackParams = { readonly "mediaId": string, readonly "mediaType": "song" | "podcast", readonly "positionMs": number, readonly "state": "starting" | "playing" | "paused" | "stopped", readonly "playbackRate"?: number, readonly "ignoreScrobble"?: boolean }

export const ReportPlaybackParams = Schema.Struct({ "mediaId": Schema.String, "mediaType": Schema.Literals(["song", "podcast"]), "positionMs": Schema.Int.check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })), "state": Schema.Literals(["starting", "playing", "paused", "stopped"]), "playbackRate": Schema.optionalKey(Schema.Number.annotate({ "default": 1, "format": "float" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "ignoreScrobble": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })) })

export type ReportPlayback200 = SubsonicResponse

export const ReportPlayback200 = SubsonicResponse

export type PostReportPlaybackRequestFormUrlEncoded = { readonly "mediaId": string, readonly "mediaType": "song" | "podcast", readonly "positionMs": number, readonly "state": "starting" | "playing" | "paused" | "stopped", readonly "playbackRate"?: number, readonly "ignoreScrobble"?: boolean } & { readonly [x: string]: Schema.Json }

export const PostReportPlaybackRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "mediaId": Schema.String.annotate({ "description": "TThe ID of the media." }), "mediaType": Schema.Literals(["song", "podcast"]).annotate({ "description": "The type of the media." }), "positionMs": Schema.Number.annotate({ "description": "The playback position in milliseconds." }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })), "state": Schema.Literals(["starting", "playing", "paused", "stopped"]).annotate({ "description": "Playback state." }), "playbackRate": Schema.optionalKey(Schema.Number.annotate({ "description": "Playback speed multiplier.", "default": 1, "format": "float" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "ignoreScrobble": Schema.optionalKey(Schema.Boolean.annotate({ "description": "If true, server should only update now-playing display/state and should not trigger scrobble/playcount side effects.", "default": false })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostReportPlayback200 = SubsonicResponse

export const PostReportPlayback200 = SubsonicResponse

export type SavePlayQueueParams = { readonly "id"?: string, readonly "current"?: string, readonly "position"?: number }

export const SavePlayQueueParams = Schema.Struct({ "id": Schema.optionalKey(Schema.String), "current": Schema.optionalKey(Schema.String), "position": Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))) })

export type SavePlayQueue200 = SubsonicResponse

export const SavePlayQueue200 = SubsonicResponse

export type PostSavePlayQueueRequestFormUrlEncoded = { readonly "id"?: string, readonly "current"?: string, readonly "position"?: number } & { readonly [x: string]: Schema.Json }

export const PostSavePlayQueueRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.optionalKey(Schema.String.annotate({ "description": "ID of a song in the play queue. Use one id parameter for each song in the play queue. Specify no IDs to clear" })), "current": Schema.optionalKey(Schema.String.annotate({ "description": "The ID of the current playing song. This is required if one or mode IDs is provided" })), "position": Schema.optionalKey(Schema.Number.annotate({ "description": "The position in milliseconds within the currently playing song." }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostSavePlayQueue200 = SubsonicResponse

export const PostSavePlayQueue200 = SubsonicResponse

export type SavePlayQueueByIndexParams = { readonly "id"?: string, readonly "currentIndex"?: number, readonly "position"?: number }

export const SavePlayQueueByIndexParams = Schema.Struct({ "id": Schema.optionalKey(Schema.String), "currentIndex": Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "position": Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))) })

export type SavePlayQueueByIndex200 = SubsonicResponse

export const SavePlayQueueByIndex200 = SubsonicResponse

export type PostSavePlayQueueByIndexRequestFormUrlEncoded = { readonly "id"?: string, readonly "currentIndex"?: string, readonly "position"?: number } & { readonly [x: string]: Schema.Json }

export const PostSavePlayQueueByIndexRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.optionalKey(Schema.String.annotate({ "description": "ID of a song in the play queue. Use one id parameter for each song in the play queue. Specify no IDs to clear" })), "currentIndex": Schema.optionalKey(Schema.String.annotate({ "description": "The index of the current playing song. This is required if one or more IDs is provided." })), "position": Schema.optionalKey(Schema.Number.annotate({ "description": "The position in milliseconds within the currently playing song." }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostSavePlayQueueByIndex200 = SubsonicResponse

export const PostSavePlayQueueByIndex200 = SubsonicResponse

export type ScrobbleParams = { readonly "id": string, readonly "time"?: number, readonly "submission"?: boolean }

export const ScrobbleParams = Schema.Struct({ "id": Schema.String, "time": Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "submission": Schema.optionalKey(Schema.Boolean.annotate({ "default": true })) })

export type Scrobble200 = SubsonicResponse

export const Scrobble200 = SubsonicResponse

export type PostScrobbleRequestFormUrlEncoded = { readonly "id": string, readonly "time"?: number, readonly "submission"?: boolean } & { readonly [x: string]: Schema.Json }

export const PostScrobbleRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "A string which uniquely identifies the file to scrobble." }), "time": Schema.optionalKey(Schema.Number.annotate({ "description": "(Since 1.8.0) The time (in milliseconds since 1 Jan 1970) at which the song was listened to." }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "submission": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether this is a “submission” or a “now playing” notification.", "default": true })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostScrobble200 = SubsonicResponse

export const PostScrobble200 = SubsonicResponse

export type SearchParams = { readonly "artist"?: string, readonly "album"?: string, readonly "title"?: string, readonly "any"?: boolean, readonly "count"?: number, readonly "offset"?: number, readonly "newerThan"?: number }

export const SearchParams = Schema.Struct({ "artist": Schema.optionalKey(Schema.String), "album": Schema.optionalKey(Schema.String), "title": Schema.optionalKey(Schema.String), "any": Schema.optionalKey(Schema.Boolean), "count": Schema.optionalKey(Schema.Number.annotate({ "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "offset": Schema.optionalKey(Schema.Number.annotate({ "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "newerThan": Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))) })

export type Search200 = SearchResponse

export const Search200 = SearchResponse

export type PostSearchRequestFormUrlEncoded = { readonly "artist"?: string, readonly "album"?: string, readonly "title"?: string, readonly "any"?: boolean, readonly "count"?: number, readonly "offset"?: number, readonly "newerThan"?: number } & { readonly [x: string]: Schema.Json }

export const PostSearchRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "artist": Schema.optionalKey(Schema.String.annotate({ "description": "Artist to search for." })), "album": Schema.optionalKey(Schema.String.annotate({ "description": "Album to search for." })), "title": Schema.optionalKey(Schema.String.annotate({ "description": "Song title to search for." })), "any": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Searches all fields.", "default": false })), "count": Schema.optionalKey(Schema.Number.annotate({ "description": "Maximum number of results to return.", "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "offset": Schema.optionalKey(Schema.Number.annotate({ "description": "Search result offset. Used for paging.", "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "newerThan": Schema.optionalKey(Schema.Number.annotate({ "description": "Only return matches that are newer than this. Given as milliseconds since 1970." }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostSearch200 = SearchResponse

export const PostSearch200 = SearchResponse

export type Search2Params = { readonly "query": string, readonly "artistCount"?: number, readonly "artistOffset"?: number, readonly "albumCount"?: number, readonly "albumOffset"?: number, readonly "songCount"?: number, readonly "songOffset"?: number, readonly "musicFolderId"?: string }

export const Search2Params = Schema.Struct({ "query": Schema.String, "artistCount": Schema.optionalKey(Schema.Number.annotate({ "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "artistOffset": Schema.optionalKey(Schema.Number.annotate({ "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "albumCount": Schema.optionalKey(Schema.Number.annotate({ "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "albumOffset": Schema.optionalKey(Schema.Number.annotate({ "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "songCount": Schema.optionalKey(Schema.Number.annotate({ "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "songOffset": Schema.optionalKey(Schema.Number.annotate({ "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "musicFolderId": Schema.optionalKey(Schema.String) })

export type Search2200 = Search2Response

export const Search2200 = Search2Response

export type PostSearch2RequestFormUrlEncoded = { readonly "query": string, readonly "artistCount"?: number, readonly "artistOffset"?: number, readonly "albumCount"?: number, readonly "albumOffset"?: number, readonly "songCount"?: number, readonly "songOffset"?: number, readonly "musicFolderId"?: string } & { readonly [x: string]: Schema.Json }

export const PostSearch2RequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "query": Schema.String.annotate({ "description": "Search query." }), "artistCount": Schema.optionalKey(Schema.Number.annotate({ "description": "Maximum number of artists to return.", "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "artistOffset": Schema.optionalKey(Schema.Number.annotate({ "description": "Search result offset for artists. Used for paging.", "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "albumCount": Schema.optionalKey(Schema.Number.annotate({ "description": "Maximum number of albums to return.", "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "albumOffset": Schema.optionalKey(Schema.Number.annotate({ "description": "Search result offset for albums. Used for paging.", "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "songCount": Schema.optionalKey(Schema.Number.annotate({ "description": "Maximum number of songs to return.", "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "songOffset": Schema.optionalKey(Schema.Number.annotate({ "description": "Search result offset for songs. Used for paging.", "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "musicFolderId": Schema.optionalKey(Schema.String.annotate({ "description": "(Since 1.12.0) Only return albums in the music folder with the given ID. See `getMusicFolders`." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostSearch2200 = Search2Response

export const PostSearch2200 = Search2Response

export type Search3Params = { readonly "query": string, readonly "artistCount"?: number, readonly "artistOffset"?: number, readonly "albumCount"?: number, readonly "albumOffset"?: number, readonly "songCount"?: number, readonly "songOffset"?: number, readonly "musicFolderId"?: string }

export const Search3Params = Schema.Struct({ "query": Schema.String, "artistCount": Schema.optionalKey(Schema.Number.annotate({ "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "artistOffset": Schema.optionalKey(Schema.Number.annotate({ "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "albumCount": Schema.optionalKey(Schema.Number.annotate({ "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "albumOffset": Schema.optionalKey(Schema.Number.annotate({ "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "songCount": Schema.optionalKey(Schema.Number.annotate({ "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "songOffset": Schema.optionalKey(Schema.Number.annotate({ "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "musicFolderId": Schema.optionalKey(Schema.String) })

export type Search3200 = Search3Response

export const Search3200 = Search3Response

export type PostSearch3RequestFormUrlEncoded = { readonly "query": string, readonly "artistCount"?: number, readonly "artistOffset"?: number, readonly "albumCount"?: number, readonly "albumOffset"?: number, readonly "songCount"?: number, readonly "songOffset"?: number, readonly "musicFolderId"?: string } & { readonly [x: string]: Schema.Json }

export const PostSearch3RequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "query": Schema.String.annotate({ "description": "Search query. Servers must support an empty query and return all the data to allow clients to properly access all the media information for offline sync." }), "artistCount": Schema.optionalKey(Schema.Number.annotate({ "description": "Maximum number of artists to return.", "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "artistOffset": Schema.optionalKey(Schema.Number.annotate({ "description": "Search result offset for artists. Used for paging.", "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "albumCount": Schema.optionalKey(Schema.Number.annotate({ "description": "Maximum number of albums to return.", "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "albumOffset": Schema.optionalKey(Schema.Number.annotate({ "description": "Search result offset for albums. Used for paging.", "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "songCount": Schema.optionalKey(Schema.Number.annotate({ "description": "Maximum number of songs to return.", "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "songOffset": Schema.optionalKey(Schema.Number.annotate({ "description": "Search result offset for songs. Used for paging.", "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "musicFolderId": Schema.optionalKey(Schema.String.annotate({ "description": "(Since 1.12.0) Only return albums in the music folder with the given ID. See `getMusicFolders`." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostSearch3200 = Search3Response

export const PostSearch3200 = Search3Response

export type SetRatingParams = { readonly "id": string, readonly "rating": number }

export const SetRatingParams = Schema.Struct({ "id": Schema.String, "rating": Schema.Int.check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(5).annotate({ "expected": "a value less than or equal to 5" })) })

export type SetRating200 = SubsonicResponse

export const SetRating200 = SubsonicResponse

export type PostSetRatingRequestFormUrlEncoded = { readonly "id": string, readonly "rating": number } & { readonly [x: string]: Schema.Json }

export const PostSetRatingRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "A string which uniquely identifies the file (song) or folder (album/artist) to rate." }), "rating": Schema.Number.annotate({ "description": "The rating between 1 and 5 (inclusive), or 0 to remove the rating." }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(5).annotate({ "expected": "a value less than or equal to 5" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostSetRating200 = SubsonicResponse

export const PostSetRating200 = SubsonicResponse

export type StarParams = { readonly "id"?: globalThis.ReadonlyArray<string>, readonly "albumId"?: globalThis.ReadonlyArray<string>, readonly "artistId"?: globalThis.ReadonlyArray<string> }

export const StarParams = Schema.Struct({ "id": Schema.optionalKey(Schema.Array(Schema.String)), "albumId": Schema.optionalKey(Schema.Array(Schema.String)), "artistId": Schema.optionalKey(Schema.Array(Schema.String)) })

export type Star200 = SubsonicResponse

export const Star200 = SubsonicResponse

export type PostStarRequestFormUrlEncoded = { readonly "id"?: globalThis.ReadonlyArray<string>, readonly "albumId"?: globalThis.ReadonlyArray<string>, readonly "artistId"?: globalThis.ReadonlyArray<string> } & { readonly [x: string]: Schema.Json }

export const PostStarRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "The ID of the file (song) or folder (album/artist) to star. Multiple parameters allowed." })), "albumId": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "The ID of an album to star. Use this rather than `id` if the client accesses the media collection according to ID3 tags rather than file structure. Multiple parameters allowed." })), "artistId": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "The ID of an artist to star. Use this rather than `id` if the client accesses the media collection according to ID3 tags rather than file structure. Multiple parameters allowed." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostStar200 = SubsonicResponse

export const PostStar200 = SubsonicResponse

export type StartScan200 = StartScanResponse

export const StartScan200 = StartScanResponse

export type PostStartScanRequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostStartScanRequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostStartScan200 = StartScanResponse

export const PostStartScan200 = StartScanResponse

export type StreamParams = { readonly "id": string, readonly "maxBitRate"?: number, readonly "format"?: string, readonly "timeOffset"?: number, readonly "size"?: string, readonly "estimateContentLength"?: boolean, readonly "converted"?: boolean }

export const StreamParams = Schema.Struct({ "id": Schema.String, "maxBitRate": Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "format": Schema.optionalKey(Schema.String), "timeOffset": Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "size": Schema.optionalKey(Schema.String.check(Schema.isPattern(new globalThis.RegExp("^[0-9]+x[0-9]+$", "u")).annotate({ "expected": "a string matching the RegExp ^[0-9]+x[0-9]+$" }))), "estimateContentLength": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "converted": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })) })

export type PostStreamRequestFormUrlEncoded = { readonly "id": string, readonly "maxBitRate"?: number, readonly "format"?: string, readonly "timeOffset"?: number, readonly "size"?: string, readonly "estimateContentLength"?: boolean, readonly "converted"?: boolean } & { readonly [x: string]: Schema.Json }

export const PostStreamRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "A string which uniquely identifies the file to stream. Obtained by calls to getMusicDirectory." }), "maxBitRate": Schema.optionalKey(Schema.Number.annotate({ "description": "(Since 1.2.0) If specified, the server will attempt to limit the bitrate to this value, in kilobits per second. If set to zero, no limit is imposed." }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "format": Schema.optionalKey(Schema.String.annotate({ "description": "(Since 1.6.0) Specifies the preferred target format (e.g., “mp3” or “flv”) in case there are multiple applicable transcodings. Starting with 1.9.0 you can use the special value “raw” to disable transcoding." })), "timeOffset": Schema.optionalKey(Schema.Number.annotate({ "description": "By default only applicable to video streaming. If specified, start streaming at the given offset (in seconds) into the media. The `Transcode Offset` extension enables the parameter to music too." }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "size": Schema.optionalKey(Schema.String.annotate({ "description": "(Since 1.6.0) Only applicable to video streaming. Requested video size specified as WxH, for instance “640x480”." }).check(Schema.isPattern(new globalThis.RegExp("^[0-9]+x[0-9]+$", "u")).annotate({ "expected": "a string matching the RegExp ^[0-9]+x[0-9]+$" }))), "estimateContentLength": Schema.optionalKey(Schema.Boolean.annotate({ "description": "(Since 1.8.0). If set to “true”, the Content-Length HTTP header will be set to an estimated value for transcoded or downsampled media.", "default": false })), "converted": Schema.optionalKey(Schema.Boolean.annotate({ "description": "(Since 1.14.0) Only applicable to video streaming. Servers can optimize videos for streaming by converting them to MP4. If a conversion exists for the video in question, then setting this parameter to “true” will cause the converted video to be returned instead of the original.", "default": false })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type TokenInfo200 = GetTokenInfoResponse

export const TokenInfo200 = GetTokenInfoResponse

export type PostTokenInfoRequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostTokenInfoRequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostTokenInfo200 = GetTokenInfoResponse

export const PostTokenInfo200 = GetTokenInfoResponse

export type UnstarParams = { readonly "id"?: globalThis.ReadonlyArray<string>, readonly "albumId"?: globalThis.ReadonlyArray<string>, readonly "artistId"?: globalThis.ReadonlyArray<string> }

export const UnstarParams = Schema.Struct({ "id": Schema.optionalKey(Schema.Array(Schema.String)), "albumId": Schema.optionalKey(Schema.Array(Schema.String)), "artistId": Schema.optionalKey(Schema.Array(Schema.String)) })

export type Unstar200 = SubsonicResponse

export const Unstar200 = SubsonicResponse

export type PostUnstarRequestFormUrlEncoded = { readonly "id"?: Schema.Json, readonly "albumId"?: Schema.Json, readonly "artistId"?: Schema.Json } & { readonly [x: string]: Schema.Json }

export const PostUnstarRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.optionalKey(Schema.Json.annotate({ "expected": "JSON value", "description": "The ID of the file (song) or folder (album/artist) to unstar. Multiple parameters allowed." })), "albumId": Schema.optionalKey(Schema.Json.annotate({ "expected": "JSON value", "description": "The ID of an album to unstar. Use this rather than `id` if the client accesses the media collection according to ID3 tags rather than file structure. Multiple parameters allowed." })), "artistId": Schema.optionalKey(Schema.Json.annotate({ "expected": "JSON value", "description": "The ID of an artist to unstar. Use this rather than `id` if the client accesses the media collection according to ID3 tags rather than file structure. Multiple parameters allowed." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostUnstar200 = SubsonicResponse

export const PostUnstar200 = SubsonicResponse

export type UpdateInternetRadioStationParams = { readonly "id": string, readonly "streamUrl": string, readonly "name": string, readonly "homepageUrl"?: string }

export const UpdateInternetRadioStationParams = Schema.Struct({ "id": Schema.String, "streamUrl": Schema.String, "name": Schema.String, "homepageUrl": Schema.optionalKey(Schema.String) })

export type UpdateInternetRadioStation200 = SubsonicResponse

export const UpdateInternetRadioStation200 = SubsonicResponse

export type PostUpdateInternetRadioStationRequestFormUrlEncoded = { readonly "id": string, readonly "streamUrl": string, readonly "name": string, readonly "homepageUrl"?: string } & { readonly [x: string]: Schema.Json }

export const PostUpdateInternetRadioStationRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The ID of the station." }), "streamUrl": Schema.String.annotate({ "description": "The stream URL for the station." }), "name": Schema.String.annotate({ "description": "The user-defined name for the station." }), "homepageUrl": Schema.optionalKey(Schema.String.annotate({ "description": "The home page URL for the station." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostUpdateInternetRadioStation200 = SubsonicResponse

export const PostUpdateInternetRadioStation200 = SubsonicResponse

export type UpdatePlaylistParams = { readonly "playlistId": string, readonly "name"?: string, readonly "comment"?: string, readonly "public"?: boolean, readonly "songIdToAdd"?: globalThis.ReadonlyArray<string>, readonly "songIndexToRemove"?: globalThis.ReadonlyArray<number> }

export const UpdatePlaylistParams = Schema.Struct({ "playlistId": Schema.String, "name": Schema.optionalKey(Schema.String), "comment": Schema.optionalKey(Schema.String), "public": Schema.optionalKey(Schema.Boolean), "songIdToAdd": Schema.optionalKey(Schema.Array(Schema.String)), "songIndexToRemove": Schema.optionalKey(Schema.Array(Schema.Int)) })

export type UpdatePlaylist200 = SubsonicResponse

export const UpdatePlaylist200 = SubsonicResponse

export type PostUpdatePlaylistRequestFormUrlEncoded = { readonly "playlistId": string, readonly "name"?: string, readonly "comment"?: string, readonly "public"?: boolean, readonly "songIdToAdd"?: globalThis.ReadonlyArray<string>, readonly "songIndexToRemove"?: globalThis.ReadonlyArray<number> } & { readonly [x: string]: Schema.Json }

export const PostUpdatePlaylistRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "playlistId": Schema.String.annotate({ "description": "The playlist ID." }), "name": Schema.optionalKey(Schema.String.annotate({ "description": "The human-readable name of the playlist." })), "comment": Schema.optionalKey(Schema.String.annotate({ "description": "The playlist comment." })), "public": Schema.optionalKey(Schema.Boolean.annotate({ "description": "`true` if the playlist should be visible to all users, `false` otherwise." })), "songIdToAdd": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "Add this song with this ID to the playlist. Multiple parameters allowed." })), "songIndexToRemove": Schema.optionalKey(Schema.Array(Schema.Int).annotate({ "description": "Remove the song at this position in the playlist. Multiple parameters allowed." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostUpdatePlaylist200 = SubsonicResponse

export const PostUpdatePlaylist200 = SubsonicResponse

export type UpdateShareParams = { readonly "id": string, readonly "description"?: string, readonly "expires"?: number }

export const UpdateShareParams = Schema.Struct({ "id": Schema.String, "description": Schema.optionalKey(Schema.String), "expires": Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))) })

export type UpdateShare200 = SubsonicResponse

export const UpdateShare200 = SubsonicResponse

export type PostUpdateShareRequestFormUrlEncoded = { readonly "id": string, readonly "description"?: string, readonly "expires"?: number } & { readonly [x: string]: Schema.Json }

export const PostUpdateShareRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "ID of the share to update." }), "description": Schema.optionalKey(Schema.String.annotate({ "description": "A user-defined description that will be displayed to people visiting the shared media." })), "expires": Schema.optionalKey(Schema.Number.annotate({ "description": "The time at which the share expires. Given as milliseconds since 1970, or zero to remove the expiration." }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostUpdateShare200 = SubsonicResponse

export const PostUpdateShare200 = SubsonicResponse

export type UpdateUserParams = { readonly "username": string, readonly "password": string, readonly "email"?: string, readonly "ldapAuthenticated"?: boolean, readonly "adminRole"?: boolean, readonly "settingsRole"?: boolean, readonly "streamRole"?: boolean, readonly "jukeboxRole"?: boolean, readonly "downloadRole"?: boolean, readonly "uploadRole"?: boolean, readonly "coverArtRole"?: boolean, readonly "commentRole"?: boolean, readonly "podcastRole"?: boolean, readonly "shareRole"?: boolean, readonly "videoConversionRole"?: boolean, readonly "musicFolderId"?: globalThis.ReadonlyArray<string>, readonly "maxBitRate"?: 0 | 32 | 40 | 48 | 56 | 64 | 80 | 96 | 112 | 128 | 160 | 192 | 224 | 256 | 320 }

export const UpdateUserParams = Schema.Struct({ "username": Schema.String, "password": Schema.String, "email": Schema.optionalKey(Schema.String), "ldapAuthenticated": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "adminRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "settingsRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": true })), "streamRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": true })), "jukeboxRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "downloadRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "uploadRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "coverArtRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "commentRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "podcastRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "shareRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "videoConversionRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "musicFolderId": Schema.optionalKey(Schema.Array(Schema.String)), "maxBitRate": Schema.optionalKey(Schema.Literals([0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320])) })

export type UpdateUser200 = SubsonicResponse

export const UpdateUser200 = SubsonicResponse

export type PostUpdateUserRequestFormUrlEncoded = { readonly "username": string, readonly "password": string, readonly "email"?: string, readonly "ldapAuthenticated"?: boolean, readonly "adminRole"?: boolean, readonly "settingsRole"?: boolean, readonly "streamRole"?: boolean, readonly "jukeboxRole"?: boolean, readonly "downloadRole"?: boolean, readonly "uploadRole"?: boolean, readonly "coverArtRole"?: boolean, readonly "commentRole"?: boolean, readonly "podcastRole"?: boolean, readonly "shareRole"?: boolean, readonly "videoConversionRole"?: boolean, readonly "musicFolderId"?: globalThis.ReadonlyArray<string>, readonly "maxBitRate"?: 0 | 32 | 40 | 48 | 56 | 64 | 80 | 96 | 112 | 128 | 160 | 192 | 224 | 256 | 320 } & { readonly [x: string]: Schema.Json }

export const PostUpdateUserRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "username": Schema.String.annotate({ "description": "The name of the user." }), "password": Schema.String.annotate({ "description": "The password of the user, either in clear text or hex-encoded." }), "email": Schema.optionalKey(Schema.String.annotate({ "description": "The email address of the user." })), "ldapAuthenticated": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is authenticated in LDAP.", "default": false })), "adminRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is an administrator.", "default": false })), "settingsRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is allowed to change personal settings and password.", "default": true })), "streamRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is allowed to play files.", "default": true })), "jukeboxRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is allowed to play files in jukebox mode.", "default": false })), "downloadRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is allowed to download files.", "default": false })), "uploadRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is allowed to upload files.", "default": false })), "coverArtRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is allowed to change cover art and tags.", "default": false })), "commentRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is allowed to create and edit comments and ratings.", "default": false })), "podcastRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is allowed to administrate Podcasts.", "default": false })), "shareRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is allowed to share files with anyone.", "default": false })), "videoConversionRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "(Since 1.15.0) Whether the user is allowed to start video conversions.", "default": false })), "musicFolderId": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "(Since 1.12.0) IDs of the music folders the user is allowed access to. Include the parameter once for each folder." })), "maxBitRate": Schema.optionalKey(Schema.Literals([0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]).annotate({ "description": "(Since 1.13.0) The maximum bit rate (in Kbps) for the user. Audio streams of higher bit rates are automatically downsampled to this bit rate. Legal values: 0 (no limit), 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostUpdateUser200 = SubsonicResponse

export const PostUpdateUser200 = SubsonicResponse

export interface OperationConfig {
  /**
   * Whether or not the response should be included in the value returned from
   * an operation.
   *
   * If set to `true`, a tuple of `[A, HttpClientResponse]` will be returned,
   * where `A` is the success type of the operation.
   *
   * If set to `false`, only the success type of the operation will be returned.
   */
  readonly includeResponse?: boolean | undefined
}

/**
 * A utility type which optionally includes the response in the return result
 * of an operation based upon the value of the `includeResponse` configuration
 * option.
 */
export type WithOptionalResponse<A, Config extends OperationConfig | undefined> = Config extends {
  readonly includeResponse: true
} ? [A, HttpClientResponse.HttpClientResponse]
  : Config extends { readonly includeResponse?: false | undefined } | undefined ? A
  : A | [A, HttpClientResponse.HttpClientResponse]

export const make = <E, R>(
  httpClient: HttpClient.HttpClient.With<E, R>,
  options: {
    readonly transformClient?: ((client: HttpClient.HttpClient.With<E, R>) => Effect.Effect<HttpClient.HttpClient.With<E, R>>) | undefined
  } = {}
): OpenSubsonic<E, R> => {
  const unexpectedStatus = (response: HttpClientResponse.HttpClientResponse) =>
    Effect.flatMap(
      Effect.orElseSucceed(response.json, () => "Unexpected status code"),
      (description) =>
        Effect.fail(
          new HttpClientError.HttpClientError({
            reason: new HttpClientError.StatusCodeError({
              request: response.request,
              response,
              description: typeof description === "string" ? description : JSON.stringify(description),
            }),
          }),
        ),
    )
  const withResponse = <Config extends OperationConfig>(config: Config | undefined) => (
    f: (response: HttpClientResponse.HttpClientResponse) => Effect.Effect<any, any>,
  ): (request: HttpClientRequest.HttpClientRequest) => Effect.Effect<any, any, R> => {
    const withOptionalResponse = (
      config?.includeResponse
        ? (response: HttpClientResponse.HttpClientResponse) => Effect.map(f(response), (a) => [a, response])
        : (response: HttpClientResponse.HttpClientResponse) => f(response)
    ) as any
    return options?.transformClient
      ? (request) =>
          Effect.flatMap(
            Effect.flatMap(options.transformClient!(httpClient), (client) => client.execute(request)),
            withOptionalResponse
          )
      : (request) => Effect.flatMap(httpClient.execute(request), withOptionalResponse)
  }
  const executeStreamRequest = (request: HttpClientRequest.HttpClientRequest) =>
    Effect.suspend(() =>
      options.transformClient
        ? Effect.flatMap(options.transformClient(httpClient), (client) => HttpClient.filterStatusOk(client).execute(request))
        : HttpClient.filterStatusOk(httpClient).execute(request)
    )
  const decodeBinary = (response: HttpClientResponse.HttpClientResponse) =>
    Effect.map(response.arrayBuffer, (buffer) => new Uint8Array(buffer))
  const binaryRequest = (request: HttpClientRequest.HttpClientRequest): Stream.Stream<Uint8Array, E | HttpClientError.HttpClientError, R> =>
    executeStreamRequest(request).pipe(
      Effect.map((response) => response.stream),
      Stream.unwrap
    )
  const decodeVoidError = <const Tag extends string>(tag: Tag) =>
    (response: HttpClientResponse.HttpClientResponse) =>
      Effect.fail(OpenSubsonicError(tag, undefined, response))
  const decodeSuccess =
    <Schema extends Schema.Constraint>(schema: Schema) =>
    (response: HttpClientResponse.HttpClientResponse) =>
      HttpClientResponse.schemaBodyJson(schema)(response)
  return {
    httpClient,
    "getAddChatMessage": (options: Parameters<OpenSubsonic["getAddChatMessage"]>[0]) => HttpClientRequest.get("/rest/addChatMessage").pipe(
      HttpClientRequest.setUrlParams({ "message": options.params["message"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetAddChatMessage200),
      orElse: unexpectedStatus
    }))
    ),
    "postAddChatMessage": (options: Parameters<OpenSubsonic["postAddChatMessage"]>[0]) => HttpClientRequest.post("/rest/addChatMessage").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostAddChatMessage200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "changePassword": (options: Parameters<OpenSubsonic["changePassword"]>[0]) => HttpClientRequest.get("/rest/changePassword").pipe(
      HttpClientRequest.setUrlParams({ "username": options.params["username"] as any, "password": options.params["password"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(ChangePassword200),
      orElse: unexpectedStatus
    }))
    ),
    "postChangePassword": (options: Parameters<OpenSubsonic["postChangePassword"]>[0]) => HttpClientRequest.post("/rest/changePassword").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostChangePassword200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "createBookmark": (options: Parameters<OpenSubsonic["createBookmark"]>[0]) => HttpClientRequest.get("/rest/createBookmark").pipe(
      HttpClientRequest.setUrlParams({ "id": options.params["id"] as any, "position": options.params["position"] as any, "comment": options.params["comment"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(CreateBookmark200),
      orElse: unexpectedStatus
    }))
    ),
    "postCreateBookmark": (options: Parameters<OpenSubsonic["postCreateBookmark"]>[0]) => HttpClientRequest.post("/rest/createBookmark").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostCreateBookmark200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "createInternetRadioStation": (options: Parameters<OpenSubsonic["createInternetRadioStation"]>[0]) => HttpClientRequest.get("/rest/createInternetRadioStation").pipe(
      HttpClientRequest.setUrlParams({ "streamUrl": options.params["streamUrl"] as any, "name": options.params["name"] as any, "homepageUrl": options.params["homepageUrl"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(CreateInternetRadioStation200),
      orElse: unexpectedStatus
    }))
    ),
    "postCreateInternetRadioStation": (options: Parameters<OpenSubsonic["postCreateInternetRadioStation"]>[0]) => HttpClientRequest.post("/rest/createInternetRadioStation").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostCreateInternetRadioStation200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "createPlaylist": (options: Parameters<OpenSubsonic["createPlaylist"]>[0]) => HttpClientRequest.get("/rest/createPlaylist").pipe(
      HttpClientRequest.setUrlParams({ "playlistId": options?.params?.["playlistId"] as any, "name": options?.params?.["name"] as any, "songId": options?.params?.["songId"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(CreatePlaylist200),
      orElse: unexpectedStatus
    }))
    ),
    "postCreatePlaylist": (options: Parameters<OpenSubsonic["postCreatePlaylist"]>[0]) => HttpClientRequest.post("/rest/createPlaylist").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostCreatePlaylist200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "createPodcastChannel": (options: Parameters<OpenSubsonic["createPodcastChannel"]>[0]) => HttpClientRequest.get("/rest/createPodcastChannel").pipe(
      HttpClientRequest.setUrlParams({ "url": options.params["url"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(CreatePodcastChannel200),
      orElse: unexpectedStatus
    }))
    ),
    "postCreatePodcastChannel": (options: Parameters<OpenSubsonic["postCreatePodcastChannel"]>[0]) => HttpClientRequest.post("/rest/createPodcastChannel").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostCreatePodcastChannel200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "createShare": (options: Parameters<OpenSubsonic["createShare"]>[0]) => HttpClientRequest.get("/rest/createShare").pipe(
      HttpClientRequest.setUrlParams({ "id": options.params["id"] as any, "description": options.params["description"] as any, "expires": options.params["expires"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(CreateShare200),
      orElse: unexpectedStatus
    }))
    ),
    "postCreateShare": (options: Parameters<OpenSubsonic["postCreateShare"]>[0]) => HttpClientRequest.post("/rest/createShare").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostCreateShare200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "createUser": (options: Parameters<OpenSubsonic["createUser"]>[0]) => HttpClientRequest.get("/rest/createUser").pipe(
      HttpClientRequest.setUrlParams({ "username": options.params["username"] as any, "password": options.params["password"] as any, "email": options.params["email"] as any, "ldapAuthenticated": options.params["ldapAuthenticated"] as any, "adminRole": options.params["adminRole"] as any, "settingsRole": options.params["settingsRole"] as any, "streamRole": options.params["streamRole"] as any, "jukeboxRole": options.params["jukeboxRole"] as any, "downloadRole": options.params["downloadRole"] as any, "uploadRole": options.params["uploadRole"] as any, "playlistRole": options.params["playlistRole"] as any, "coverArtRole": options.params["coverArtRole"] as any, "commentRole": options.params["commentRole"] as any, "podcastRole": options.params["podcastRole"] as any, "shareRole": options.params["shareRole"] as any, "videoConversionRole": options.params["videoConversionRole"] as any, "musicFolderId": options.params["musicFolderId"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(CreateUser200),
      orElse: unexpectedStatus
    }))
    ),
    "postCreateUser": (options: Parameters<OpenSubsonic["postCreateUser"]>[0]) => HttpClientRequest.post("/rest/createUser").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostCreateUser200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "deleteBookmark": (options: Parameters<OpenSubsonic["deleteBookmark"]>[0]) => HttpClientRequest.get("/rest/deleteBookmark").pipe(
      HttpClientRequest.setUrlParams({ "id": options.params["id"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(DeleteBookmark200),
      orElse: unexpectedStatus
    }))
    ),
    "postDeleteBookmark": (options: Parameters<OpenSubsonic["postDeleteBookmark"]>[0]) => HttpClientRequest.post("/rest/deleteBookmark").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostDeleteBookmark200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "deleteInternetRadioStation": (options: Parameters<OpenSubsonic["deleteInternetRadioStation"]>[0]) => HttpClientRequest.get("/rest/deleteInternetRadioStation").pipe(
      HttpClientRequest.setUrlParams({ "id": options.params["id"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(DeleteInternetRadioStation200),
      orElse: unexpectedStatus
    }))
    ),
    "postDeleteInternetRadioStation": (options: Parameters<OpenSubsonic["postDeleteInternetRadioStation"]>[0]) => HttpClientRequest.post("/rest/deleteInternetRadioStation").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostDeleteInternetRadioStation200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "deletePlaylist": (options: Parameters<OpenSubsonic["deletePlaylist"]>[0]) => HttpClientRequest.get("/rest/deletePlaylist").pipe(
      HttpClientRequest.setUrlParams({ "id": options.params["id"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(DeletePlaylist200),
      orElse: unexpectedStatus
    }))
    ),
    "postDeletePlaylist": (options: Parameters<OpenSubsonic["postDeletePlaylist"]>[0]) => HttpClientRequest.post("/rest/deletePlaylist").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostDeletePlaylist200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "deletePodcastChannel": (options: Parameters<OpenSubsonic["deletePodcastChannel"]>[0]) => HttpClientRequest.get("/rest/deletePodcastChannel").pipe(
      HttpClientRequest.setUrlParams({ "id": options.params["id"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(DeletePodcastChannel200),
      orElse: unexpectedStatus
    }))
    ),
    "postDeletePodcastChannel": (options: Parameters<OpenSubsonic["postDeletePodcastChannel"]>[0]) => HttpClientRequest.post("/rest/deletePodcastChannel").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostDeletePodcastChannel200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "deletePodcastEpisode": (options: Parameters<OpenSubsonic["deletePodcastEpisode"]>[0]) => HttpClientRequest.get("/rest/deletePodcastEpisode").pipe(
      HttpClientRequest.setUrlParams({ "id": options.params["id"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(DeletePodcastEpisode200),
      orElse: unexpectedStatus
    }))
    ),
    "postDeletePodcastEpisode": (options: Parameters<OpenSubsonic["postDeletePodcastEpisode"]>[0]) => HttpClientRequest.post("/rest/deletePodcastEpisode").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostDeletePodcastEpisode200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "deleteShare": (options: Parameters<OpenSubsonic["deleteShare"]>[0]) => HttpClientRequest.get("/rest/deleteShare").pipe(
      HttpClientRequest.setUrlParams({ "id": options.params["id"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(DeleteShare200),
      orElse: unexpectedStatus
    }))
    ),
    "postDeleteShare": (options: Parameters<OpenSubsonic["postDeleteShare"]>[0]) => HttpClientRequest.post("/rest/deleteShare").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostDeleteShare200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "deleteUser": (options: Parameters<OpenSubsonic["deleteUser"]>[0]) => HttpClientRequest.get("/rest/deleteUser").pipe(
      HttpClientRequest.setUrlParams({ "username": options.params["username"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(DeleteUser200),
      orElse: unexpectedStatus
    }))
    ),
    "postDeleteUser": (options: Parameters<OpenSubsonic["postDeleteUser"]>[0]) => HttpClientRequest.post("/rest/deleteUser").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostDeleteUser200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "download": (options: Parameters<OpenSubsonic["download"]>[0]) => HttpClientRequest.get("/rest/download").pipe(
      HttpClientRequest.setUrlParams({ "id": options.params["id"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeBinary,
      orElse: unexpectedStatus
    }))
    ),
    "downloadStream": (options) => HttpClientRequest.get("/rest/download").pipe(
      HttpClientRequest.setUrlParams({ "id": options.params["id"] as any }),
      binaryRequest
    ),
    "postDownload": (options: Parameters<OpenSubsonic["postDownload"]>[0]) => HttpClientRequest.post("/rest/download").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeBinary,
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "postDownloadStream": (options) => HttpClientRequest.post("/rest/download").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      binaryRequest
    ),
    "downloadPodcastEpisode": (options: Parameters<OpenSubsonic["downloadPodcastEpisode"]>[0]) => HttpClientRequest.get("/rest/downloadPodcastEpisode").pipe(
      HttpClientRequest.setUrlParams({ "id": options.params["id"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(DownloadPodcastEpisode200),
      orElse: unexpectedStatus
    }))
    ),
    "postDownloadPodcastEpisode": (options: Parameters<OpenSubsonic["postDownloadPodcastEpisode"]>[0]) => HttpClientRequest.post("/rest/downloadPodcastEpisode").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostDownloadPodcastEpisode200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "findSonicPath": (options: Parameters<OpenSubsonic["findSonicPath"]>[0]) => HttpClientRequest.get("/rest/findSonicPath").pipe(
      HttpClientRequest.setUrlParams({ "startSongId": options.params["startSongId"] as any, "endSongId": options.params["endSongId"] as any, "count": options.params["count"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(FindSonicPath200),
      orElse: unexpectedStatus
    }))
    ),
    "postFindSonicPath": (options: Parameters<OpenSubsonic["postFindSonicPath"]>[0]) => HttpClientRequest.post("/rest/findSonicPath").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostFindSonicPath200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getAlbum": (options: Parameters<OpenSubsonic["getAlbum"]>[0]) => HttpClientRequest.get("/rest/getAlbum").pipe(
      HttpClientRequest.setUrlParams({ "id": options.params["id"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetAlbum200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetAlbum": (options: Parameters<OpenSubsonic["postGetAlbum"]>[0]) => HttpClientRequest.post("/rest/getAlbum").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetAlbum200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getAlbumInfo": (options: Parameters<OpenSubsonic["getAlbumInfo"]>[0]) => HttpClientRequest.get("/rest/getAlbumInfo").pipe(
      HttpClientRequest.setUrlParams({ "id": options.params["id"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetAlbumInfo200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetAlbumInfo": (options: Parameters<OpenSubsonic["postGetAlbumInfo"]>[0]) => HttpClientRequest.post("/rest/getAlbumInfo").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetAlbumInfo200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getAlbumInfo2": (options: Parameters<OpenSubsonic["getAlbumInfo2"]>[0]) => HttpClientRequest.get("/rest/getAlbumInfo2").pipe(
      HttpClientRequest.setUrlParams({ "id": options.params["id"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetAlbumInfo2200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetAlbumInfo2": (options: Parameters<OpenSubsonic["postGetAlbumInfo2"]>[0]) => HttpClientRequest.post("/rest/getAlbumInfo2").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetAlbumInfo2200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getAlbumList": (options: Parameters<OpenSubsonic["getAlbumList"]>[0]) => HttpClientRequest.get("/rest/getAlbumList").pipe(
      HttpClientRequest.setUrlParams({ "type": options.params["type"] as any, "size": options.params["size"] as any, "offset": options.params["offset"] as any, "fromYear": options.params["fromYear"] as any, "toYear": options.params["toYear"] as any, "genre": options.params["genre"] as any, "musicFolderId": options.params["musicFolderId"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetAlbumList200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetAlbumList": (options: Parameters<OpenSubsonic["postGetAlbumList"]>[0]) => HttpClientRequest.post("/rest/getAlbumList").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetAlbumList200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getAlbumList2": (options: Parameters<OpenSubsonic["getAlbumList2"]>[0]) => HttpClientRequest.get("/rest/getAlbumList2").pipe(
      HttpClientRequest.setUrlParams({ "type": options.params["type"] as any, "size": options.params["size"] as any, "offset": options.params["offset"] as any, "fromYear": options.params["fromYear"] as any, "toYear": options.params["toYear"] as any, "genre": options.params["genre"] as any, "musicFolderId": options.params["musicFolderId"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetAlbumList2200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetAlbumList2": (options: Parameters<OpenSubsonic["postGetAlbumList2"]>[0]) => HttpClientRequest.post("/rest/getAlbumList2").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetAlbumList2200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getArtist": (options: Parameters<OpenSubsonic["getArtist"]>[0]) => HttpClientRequest.get("/rest/getArtist").pipe(
      HttpClientRequest.setUrlParams({ "id": options.params["id"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetArtist200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetArtist": (options: Parameters<OpenSubsonic["postGetArtist"]>[0]) => HttpClientRequest.post("/rest/getArtist").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetArtist200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getArtistInfo": (options: Parameters<OpenSubsonic["getArtistInfo"]>[0]) => HttpClientRequest.get("/rest/getArtistInfo").pipe(
      HttpClientRequest.setUrlParams({ "id": options.params["id"] as any, "count": options.params["count"] as any, "includeNotPresent": options.params["includeNotPresent"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetArtistInfo200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetArtistInfo": (options: Parameters<OpenSubsonic["postGetArtistInfo"]>[0]) => HttpClientRequest.post("/rest/getArtistInfo").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetArtistInfo200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getArtistInfo2": (options: Parameters<OpenSubsonic["getArtistInfo2"]>[0]) => HttpClientRequest.get("/rest/getArtistInfo2").pipe(
      HttpClientRequest.setUrlParams({ "id": options.params["id"] as any, "count": options.params["count"] as any, "includeNotPresent": options.params["includeNotPresent"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetArtistInfo2200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetArtistInfo2": (options: Parameters<OpenSubsonic["postGetArtistInfo2"]>[0]) => HttpClientRequest.post("/rest/getArtistInfo2").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetArtistInfo2200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getArtists": (options: Parameters<OpenSubsonic["getArtists"]>[0]) => HttpClientRequest.get("/rest/getArtists").pipe(
      HttpClientRequest.setUrlParams({ "musicFolderId": options?.params?.["musicFolderId"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetArtists200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetArtists": (options: Parameters<OpenSubsonic["postGetArtists"]>[0]) => HttpClientRequest.post("/rest/getArtists").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetArtists200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getAvatar": (options: Parameters<OpenSubsonic["getAvatar"]>[0]) => HttpClientRequest.get("/rest/getAvatar").pipe(
      HttpClientRequest.setUrlParams({ "username": options.params["username"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeBinary,
      orElse: unexpectedStatus
    }))
    ),
    "getAvatarStream": (options) => HttpClientRequest.get("/rest/getAvatar").pipe(
      HttpClientRequest.setUrlParams({ "username": options.params["username"] as any }),
      binaryRequest
    ),
    "postGetAvatar": (options: Parameters<OpenSubsonic["postGetAvatar"]>[0]) => HttpClientRequest.post("/rest/getAvatar").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeBinary,
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "postGetAvatarStream": (options) => HttpClientRequest.post("/rest/getAvatar").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      binaryRequest
    ),
    "getBookmarks": (options: Parameters<OpenSubsonic["getBookmarks"]>[0]) => HttpClientRequest.get("/rest/getBookmarks").pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetBookmarks200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetBookmarks": (options: Parameters<OpenSubsonic["postGetBookmarks"]>[0]) => HttpClientRequest.post("/rest/getBookmarks").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetBookmarks200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getCaptions": (options: Parameters<OpenSubsonic["getCaptions"]>[0]) => HttpClientRequest.get("/rest/getCaptions").pipe(
      HttpClientRequest.setUrlParams({ "id": options.params["id"] as any, "format": options.params["format"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeBinary,
      orElse: unexpectedStatus
    }))
    ),
    "getCaptionsStream": (options) => HttpClientRequest.get("/rest/getCaptions").pipe(
      HttpClientRequest.setUrlParams({ "id": options.params["id"] as any, "format": options.params["format"] as any }),
      binaryRequest
    ),
    "postGetCaptions": (options: Parameters<OpenSubsonic["postGetCaptions"]>[0]) => HttpClientRequest.post("/rest/getCaptions").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeBinary,
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "postGetCaptionsStream": (options) => HttpClientRequest.post("/rest/getCaptions").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      binaryRequest
    ),
    "getChatMessages": (options: Parameters<OpenSubsonic["getChatMessages"]>[0]) => HttpClientRequest.get("/rest/getChatMessages").pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetChatMessages200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetChatMessages": (options: Parameters<OpenSubsonic["postGetChatMessages"]>[0]) => HttpClientRequest.post("/rest/getChatMessages").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetChatMessages200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getCoverArt": (options: Parameters<OpenSubsonic["getCoverArt"]>[0]) => HttpClientRequest.get("/rest/getCoverArt").pipe(
      HttpClientRequest.setUrlParams({ "id": options.params["id"] as any, "size": options.params["size"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeBinary,
      orElse: unexpectedStatus
    }))
    ),
    "getCoverArtStream": (options) => HttpClientRequest.get("/rest/getCoverArt").pipe(
      HttpClientRequest.setUrlParams({ "id": options.params["id"] as any, "size": options.params["size"] as any }),
      binaryRequest
    ),
    "postGetCoverArt": (options: Parameters<OpenSubsonic["postGetCoverArt"]>[0]) => HttpClientRequest.post("/rest/getCoverArt").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeBinary,
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "postGetCoverArtStream": (options) => HttpClientRequest.post("/rest/getCoverArt").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      binaryRequest
    ),
    "getGenres": (options: Parameters<OpenSubsonic["getGenres"]>[0]) => HttpClientRequest.get("/rest/getGenres").pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetGenres200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetGenres": (options: Parameters<OpenSubsonic["postGetGenres"]>[0]) => HttpClientRequest.post("/rest/getGenres").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetGenres200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getIndexes": (options: Parameters<OpenSubsonic["getIndexes"]>[0]) => HttpClientRequest.get("/rest/getIndexes").pipe(
      HttpClientRequest.setUrlParams({ "musicFolderId": options?.params?.["musicFolderId"] as any, "ifModifiedSince": options?.params?.["ifModifiedSince"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetIndexes200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetIndexes": (options: Parameters<OpenSubsonic["postGetIndexes"]>[0]) => HttpClientRequest.post("/rest/getIndexes").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetIndexes200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getInternetRadioStations": (options: Parameters<OpenSubsonic["getInternetRadioStations"]>[0]) => HttpClientRequest.get("/rest/getInternetRadioStations").pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetInternetRadioStations200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetInternetRadioStations": (options: Parameters<OpenSubsonic["postGetInternetRadioStations"]>[0]) => HttpClientRequest.post("/rest/getInternetRadioStations").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetInternetRadioStations200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getLicense": (options: Parameters<OpenSubsonic["getLicense"]>[0]) => HttpClientRequest.get("/rest/getLicense").pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetLicense200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetLicense": (options: Parameters<OpenSubsonic["postGetLicense"]>[0]) => HttpClientRequest.post("/rest/getLicense").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetLicense200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getLyrics": (options: Parameters<OpenSubsonic["getLyrics"]>[0]) => HttpClientRequest.get("/rest/getLyrics").pipe(
      HttpClientRequest.setUrlParams({ "artist": options?.params?.["artist"] as any, "title": options?.params?.["title"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetLyrics200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetLyrics": (options: Parameters<OpenSubsonic["postGetLyrics"]>[0]) => HttpClientRequest.post("/rest/getLyrics").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetLyrics200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getLyricsBySongId": (options: Parameters<OpenSubsonic["getLyricsBySongId"]>[0]) => HttpClientRequest.get("/rest/getLyricsBySongId").pipe(
      HttpClientRequest.setUrlParams({ "id": options.params["id"] as any, "enhanced": options.params["enhanced"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetLyricsBySongId200),
      "404": decodeVoidError("404"),
      orElse: unexpectedStatus
    }))
    ),
    "postGetLyricsBySongId": (options: Parameters<OpenSubsonic["postGetLyricsBySongId"]>[0]) => HttpClientRequest.post("/rest/getLyricsBySongId").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetLyricsBySongId200),
      "404": decodeVoidError("404"),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getMusicDirectory": (options: Parameters<OpenSubsonic["getMusicDirectory"]>[0]) => HttpClientRequest.get("/rest/getMusicDirectory").pipe(
      HttpClientRequest.setUrlParams({ "id": options.params["id"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetMusicDirectory200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetMusicDirectory": (options: Parameters<OpenSubsonic["postGetMusicDirectory"]>[0]) => HttpClientRequest.post("/rest/getMusicDirectory").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetMusicDirectory200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getMusicFolders": (options: Parameters<OpenSubsonic["getMusicFolders"]>[0]) => HttpClientRequest.get("/rest/getMusicFolders").pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetMusicFolders200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetMusicFolders": (options: Parameters<OpenSubsonic["postGetMusicFolders"]>[0]) => HttpClientRequest.post("/rest/getMusicFolders").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetMusicFolders200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getNewestPodcasts": (options: Parameters<OpenSubsonic["getNewestPodcasts"]>[0]) => HttpClientRequest.get("/rest/getNewestPodcasts").pipe(
      HttpClientRequest.setUrlParams({ "count": options?.params?.["count"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetNewestPodcasts200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetNewestPodcasts": (options: Parameters<OpenSubsonic["postGetNewestPodcasts"]>[0]) => HttpClientRequest.post("/rest/getNewestPodcasts").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetNewestPodcasts200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getNowPlaying": (options: Parameters<OpenSubsonic["getNowPlaying"]>[0]) => HttpClientRequest.get("/rest/getNowPlaying").pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetNowPlaying200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetNowPlaying": (options: Parameters<OpenSubsonic["postGetNowPlaying"]>[0]) => HttpClientRequest.post("/rest/getNowPlaying").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetNowPlaying200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getOpenSubsonicExtensions": (options: Parameters<OpenSubsonic["getOpenSubsonicExtensions"]>[0]) => HttpClientRequest.get("/rest/getOpenSubsonicExtensions").pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetOpenSubsonicExtensions200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetOpenSubsonicExtensions": (options: Parameters<OpenSubsonic["postGetOpenSubsonicExtensions"]>[0]) => HttpClientRequest.post("/rest/getOpenSubsonicExtensions").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetOpenSubsonicExtensions200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getPlaylist": (options: Parameters<OpenSubsonic["getPlaylist"]>[0]) => HttpClientRequest.get("/rest/getPlaylist").pipe(
      HttpClientRequest.setUrlParams({ "id": options.params["id"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetPlaylist200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetPlaylist": (options: Parameters<OpenSubsonic["postGetPlaylist"]>[0]) => HttpClientRequest.post("/rest/getPlaylist").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetPlaylist200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getPlaylists": (options: Parameters<OpenSubsonic["getPlaylists"]>[0]) => HttpClientRequest.get("/rest/getPlaylists").pipe(
      HttpClientRequest.setUrlParams({ "username": options?.params?.["username"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetPlaylists200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetPlaylists": (options: Parameters<OpenSubsonic["postGetPlaylists"]>[0]) => HttpClientRequest.post("/rest/getPlaylists").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetPlaylists200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getPlayQueue": (options: Parameters<OpenSubsonic["getPlayQueue"]>[0]) => HttpClientRequest.get("/rest/getPlayQueue").pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetPlayQueue200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetPlayQueue": (options: Parameters<OpenSubsonic["postGetPlayQueue"]>[0]) => HttpClientRequest.post("/rest/getPlayQueue").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetPlayQueue200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getPlayQueueByIndex": (options: Parameters<OpenSubsonic["getPlayQueueByIndex"]>[0]) => HttpClientRequest.get("/rest/getPlayQueueByIndex").pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetPlayQueueByIndex200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetPlayQueueByIndex": (options: Parameters<OpenSubsonic["postGetPlayQueueByIndex"]>[0]) => HttpClientRequest.post("/rest/getPlayQueueByIndex").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetPlayQueueByIndex200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getTranscodeDecision": (options: Parameters<OpenSubsonic["getTranscodeDecision"]>[0]) => HttpClientRequest.post("/rest/getTranscodeDecision").pipe(
      HttpClientRequest.setUrlParams({ "mediaId": options.params["mediaId"] as any, "mediaType": options.params["mediaType"] as any }),
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetTranscodeDecision200),
      orElse: unexpectedStatus
    }))
    ),
    "getTranscodeStream": (options: Parameters<OpenSubsonic["getTranscodeStream"]>[0]) => HttpClientRequest.get("/rest/getTranscodeStream").pipe(
      HttpClientRequest.setUrlParams({ "mediaId": options.params["mediaId"] as any, "mediaType": options.params["mediaType"] as any, "offset": options.params["offset"] as any, "transcodeParams": options.params["transcodeParams"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeBinary,
      "400": decodeVoidError("400"),
      "401": decodeVoidError("401"),
      "404": decodeVoidError("404"),
      "500": decodeVoidError("500"),
      orElse: unexpectedStatus
    }))
    ),
    "getTranscodeStreamStream": (options) => HttpClientRequest.get("/rest/getTranscodeStream").pipe(
      HttpClientRequest.setUrlParams({ "mediaId": options.params["mediaId"] as any, "mediaType": options.params["mediaType"] as any, "offset": options.params["offset"] as any, "transcodeParams": options.params["transcodeParams"] as any }),
      binaryRequest
    ),
    "getPodcastEpisode": (options: Parameters<OpenSubsonic["getPodcastEpisode"]>[0]) => HttpClientRequest.get("/rest/getPodcastEpisode").pipe(
      HttpClientRequest.setUrlParams({ "id": options.params["id"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetPodcastEpisode200),
      "404": decodeVoidError("404"),
      orElse: unexpectedStatus
    }))
    ),
    "postGetPodcastEpisode": (options: Parameters<OpenSubsonic["postGetPodcastEpisode"]>[0]) => HttpClientRequest.post("/rest/getPodcastEpisode").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetPodcastEpisode200),
      "404": decodeVoidError("404"),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getPodcasts": (options: Parameters<OpenSubsonic["getPodcasts"]>[0]) => HttpClientRequest.get("/rest/getPodcasts").pipe(
      HttpClientRequest.setUrlParams({ "id": options?.params?.["id"] as any, "includeEpisodes": options?.params?.["includeEpisodes"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetPodcasts200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetPodcasts": (options: Parameters<OpenSubsonic["postGetPodcasts"]>[0]) => HttpClientRequest.post("/rest/getPodcasts").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetPodcasts200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getRandomSongs": (options: Parameters<OpenSubsonic["getRandomSongs"]>[0]) => HttpClientRequest.get("/rest/getRandomSongs").pipe(
      HttpClientRequest.setUrlParams({ "size": options?.params?.["size"] as any, "genre": options?.params?.["genre"] as any, "fromYear": options?.params?.["fromYear"] as any, "toYear": options?.params?.["toYear"] as any, "musicFolderId": options?.params?.["musicFolderId"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetRandomSongs200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetRandomSongs": (options: Parameters<OpenSubsonic["postGetRandomSongs"]>[0]) => HttpClientRequest.post("/rest/getRandomSongs").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetRandomSongs200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getScanStatus": (options: Parameters<OpenSubsonic["getScanStatus"]>[0]) => HttpClientRequest.get("/rest/getScanStatus").pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetScanStatus200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetScanStatus": (options: Parameters<OpenSubsonic["postGetScanStatus"]>[0]) => HttpClientRequest.post("/rest/getScanStatus").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetScanStatus200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getShares": (options: Parameters<OpenSubsonic["getShares"]>[0]) => HttpClientRequest.get("/rest/getShares").pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetShares200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetShares": (options: Parameters<OpenSubsonic["postGetShares"]>[0]) => HttpClientRequest.post("/rest/getShares").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetShares200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getSimilarSongs": (options: Parameters<OpenSubsonic["getSimilarSongs"]>[0]) => HttpClientRequest.get("/rest/getSimilarSongs").pipe(
      HttpClientRequest.setUrlParams({ "id": options.params["id"] as any, "count": options.params["count"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetSimilarSongs200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetSimilarSongs": (options: Parameters<OpenSubsonic["postGetSimilarSongs"]>[0]) => HttpClientRequest.post("/rest/getSimilarSongs").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetSimilarSongs200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getSimilarSongs2": (options: Parameters<OpenSubsonic["getSimilarSongs2"]>[0]) => HttpClientRequest.get("/rest/getSimilarSongs2").pipe(
      HttpClientRequest.setUrlParams({ "id": options.params["id"] as any, "count": options.params["count"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetSimilarSongs2200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetSimilarSongs2": (options: Parameters<OpenSubsonic["postGetSimilarSongs2"]>[0]) => HttpClientRequest.post("/rest/getSimilarSongs2").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetSimilarSongs2200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getSonicSimilarTracks": (options: Parameters<OpenSubsonic["getSonicSimilarTracks"]>[0]) => HttpClientRequest.get("/rest/getSonicSimilarTracks").pipe(
      HttpClientRequest.setUrlParams({ "id": options.params["id"] as any, "count": options.params["count"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetSonicSimilarTracks200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetSonicSimilarTracks": (options: Parameters<OpenSubsonic["postGetSonicSimilarTracks"]>[0]) => HttpClientRequest.post("/rest/getSonicSimilarTracks").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetSonicSimilarTracks200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getSong": (options: Parameters<OpenSubsonic["getSong"]>[0]) => HttpClientRequest.get("/rest/getSong").pipe(
      HttpClientRequest.setUrlParams({ "id": options.params["id"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetSong200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetSong": (options: Parameters<OpenSubsonic["postGetSong"]>[0]) => HttpClientRequest.post("/rest/getSong").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetSong200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getSongsByGenre": (options: Parameters<OpenSubsonic["getSongsByGenre"]>[0]) => HttpClientRequest.get("/rest/getSongsByGenre").pipe(
      HttpClientRequest.setUrlParams({ "genre": options.params["genre"] as any, "count": options.params["count"] as any, "offset": options.params["offset"] as any, "musicFolderId": options.params["musicFolderId"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetSongsByGenre200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetSongsByGenre": (options: Parameters<OpenSubsonic["postGetSongsByGenre"]>[0]) => HttpClientRequest.post("/rest/getSongsByGenre").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetSongsByGenre200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getStarred": (options: Parameters<OpenSubsonic["getStarred"]>[0]) => HttpClientRequest.get("/rest/getStarred").pipe(
      HttpClientRequest.setUrlParams({ "musicFolderId": options?.params?.["musicFolderId"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetStarred200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetStarred": (options: Parameters<OpenSubsonic["postGetStarred"]>[0]) => HttpClientRequest.post("/rest/getStarred").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetStarred200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getStarred2": (options: Parameters<OpenSubsonic["getStarred2"]>[0]) => HttpClientRequest.get("/rest/getStarred2").pipe(
      HttpClientRequest.setUrlParams({ "musicFolderId": options?.params?.["musicFolderId"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetStarred2200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetStarred2": (options: Parameters<OpenSubsonic["postGetStarred2"]>[0]) => HttpClientRequest.post("/rest/getStarred2").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetStarred2200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getTopSongs": (options: Parameters<OpenSubsonic["getTopSongs"]>[0]) => HttpClientRequest.get("/rest/getTopSongs").pipe(
      HttpClientRequest.setUrlParams({ "artist": options?.params?.["artist"] as any, "id": options?.params?.["id"] as any, "count": options?.params?.["count"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetTopSongs200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetTopSongs": (options: Parameters<OpenSubsonic["postGetTopSongs"]>[0]) => HttpClientRequest.post("/rest/getTopSongs").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetTopSongs200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getUser": (options: Parameters<OpenSubsonic["getUser"]>[0]) => HttpClientRequest.get("/rest/getUser").pipe(
      HttpClientRequest.setUrlParams({ "username": options.params["username"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetUser200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetUser": (options: Parameters<OpenSubsonic["postGetUser"]>[0]) => HttpClientRequest.post("/rest/getUser").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetUser200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getUsers": (options: Parameters<OpenSubsonic["getUsers"]>[0]) => HttpClientRequest.get("/rest/getUsers").pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetUsers200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetUsers": (options: Parameters<OpenSubsonic["postGetUsers"]>[0]) => HttpClientRequest.post("/rest/getUsers").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetUsers200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getVideoInfo": (options: Parameters<OpenSubsonic["getVideoInfo"]>[0]) => HttpClientRequest.get("/rest/getVideoInfo").pipe(
      HttpClientRequest.setUrlParams({ "id": options.params["id"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetVideoInfo200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetVideoInfo": (options: Parameters<OpenSubsonic["postGetVideoInfo"]>[0]) => HttpClientRequest.post("/rest/getVideoInfo").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetVideoInfo200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "getVideos": (options: Parameters<OpenSubsonic["getVideos"]>[0]) => HttpClientRequest.get("/rest/getVideos").pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetVideos200),
      orElse: unexpectedStatus
    }))
    ),
    "postGetVideos": (options: Parameters<OpenSubsonic["postGetVideos"]>[0]) => HttpClientRequest.post("/rest/getVideos").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostGetVideos200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "hlsM3U8": (options: Parameters<OpenSubsonic["hlsM3U8"]>[0]) => HttpClientRequest.get("/rest/hls.m3u8").pipe(
      HttpClientRequest.setUrlParams({ "id": options.params["id"] as any, "bitRate": options.params["bitRate"] as any, "audioTrack": options.params["audioTrack"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      orElse: unexpectedStatus
    }))
    ),
    "postHlsM3U8": (options: Parameters<OpenSubsonic["postHlsM3U8"]>[0]) => HttpClientRequest.post("/rest/hls.m3u8").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "jukeboxControl": (options: Parameters<OpenSubsonic["jukeboxControl"]>[0]) => HttpClientRequest.get("/rest/jukeboxControl").pipe(
      HttpClientRequest.setUrlParams({ "action": options.params["action"] as any, "index": options.params["index"] as any, "offset": options.params["offset"] as any, "id": options.params["id"] as any, "gain": options.params["gain"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(JukeboxControl200),
      orElse: unexpectedStatus
    }))
    ),
    "postJukeboxControl": (options: Parameters<OpenSubsonic["postJukeboxControl"]>[0]) => HttpClientRequest.post("/rest/jukeboxControl").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostJukeboxControl200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "ping": (options: Parameters<OpenSubsonic["ping"]>[0]) => HttpClientRequest.get("/rest/ping").pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(Ping200),
      orElse: unexpectedStatus
    }))
    ),
    "postPing": (options: Parameters<OpenSubsonic["postPing"]>[0]) => HttpClientRequest.post("/rest/ping").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostPing200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "refreshPodcasts": (options: Parameters<OpenSubsonic["refreshPodcasts"]>[0]) => HttpClientRequest.get("/rest/refreshPodcasts").pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(RefreshPodcasts200),
      orElse: unexpectedStatus
    }))
    ),
    "postRefreshPodcasts": (options: Parameters<OpenSubsonic["postRefreshPodcasts"]>[0]) => HttpClientRequest.post("/rest/refreshPodcasts").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostRefreshPodcasts200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "reportPlayback": (options: Parameters<OpenSubsonic["reportPlayback"]>[0]) => HttpClientRequest.get("/rest/reportPlayback").pipe(
      HttpClientRequest.setUrlParams({ "mediaId": options.params["mediaId"] as any, "mediaType": options.params["mediaType"] as any, "positionMs": options.params["positionMs"] as any, "state": options.params["state"] as any, "playbackRate": options.params["playbackRate"] as any, "ignoreScrobble": options.params["ignoreScrobble"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(ReportPlayback200),
      "404": decodeVoidError("404"),
      orElse: unexpectedStatus
    }))
    ),
    "postReportPlayback": (options: Parameters<OpenSubsonic["postReportPlayback"]>[0]) => HttpClientRequest.post("/rest/reportPlayback").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostReportPlayback200),
      "404": decodeVoidError("404"),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "savePlayQueue": (options: Parameters<OpenSubsonic["savePlayQueue"]>[0]) => HttpClientRequest.get("/rest/savePlayQueue").pipe(
      HttpClientRequest.setUrlParams({ "id": options?.params?.["id"] as any, "current": options?.params?.["current"] as any, "position": options?.params?.["position"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(SavePlayQueue200),
      orElse: unexpectedStatus
    }))
    ),
    "postSavePlayQueue": (options: Parameters<OpenSubsonic["postSavePlayQueue"]>[0]) => HttpClientRequest.post("/rest/savePlayQueue").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostSavePlayQueue200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "savePlayQueueByIndex": (options: Parameters<OpenSubsonic["savePlayQueueByIndex"]>[0]) => HttpClientRequest.get("/rest/savePlayQueueByIndex").pipe(
      HttpClientRequest.setUrlParams({ "id": options?.params?.["id"] as any, "currentIndex": options?.params?.["currentIndex"] as any, "position": options?.params?.["position"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(SavePlayQueueByIndex200),
      orElse: unexpectedStatus
    }))
    ),
    "postSavePlayQueueByIndex": (options: Parameters<OpenSubsonic["postSavePlayQueueByIndex"]>[0]) => HttpClientRequest.post("/rest/savePlayQueueByIndex").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostSavePlayQueueByIndex200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "scrobble": (options: Parameters<OpenSubsonic["scrobble"]>[0]) => HttpClientRequest.get("/rest/scrobble").pipe(
      HttpClientRequest.setUrlParams({ "id": options.params["id"] as any, "time": options.params["time"] as any, "submission": options.params["submission"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(Scrobble200),
      orElse: unexpectedStatus
    }))
    ),
    "postScrobble": (options: Parameters<OpenSubsonic["postScrobble"]>[0]) => HttpClientRequest.post("/rest/scrobble").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostScrobble200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "search": (options: Parameters<OpenSubsonic["search"]>[0]) => HttpClientRequest.get("/rest/search").pipe(
      HttpClientRequest.setUrlParams({ "artist": options?.params?.["artist"] as any, "album": options?.params?.["album"] as any, "title": options?.params?.["title"] as any, "any": options?.params?.["any"] as any, "count": options?.params?.["count"] as any, "offset": options?.params?.["offset"] as any, "newerThan": options?.params?.["newerThan"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(Search200),
      orElse: unexpectedStatus
    }))
    ),
    "postSearch": (options: Parameters<OpenSubsonic["postSearch"]>[0]) => HttpClientRequest.post("/rest/search").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostSearch200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "search2": (options: Parameters<OpenSubsonic["search2"]>[0]) => HttpClientRequest.get("/rest/search2").pipe(
      HttpClientRequest.setUrlParams({ "query": options.params["query"] as any, "artistCount": options.params["artistCount"] as any, "artistOffset": options.params["artistOffset"] as any, "albumCount": options.params["albumCount"] as any, "albumOffset": options.params["albumOffset"] as any, "songCount": options.params["songCount"] as any, "songOffset": options.params["songOffset"] as any, "musicFolderId": options.params["musicFolderId"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(Search2200),
      orElse: unexpectedStatus
    }))
    ),
    "postSearch2": (options: Parameters<OpenSubsonic["postSearch2"]>[0]) => HttpClientRequest.post("/rest/search2").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostSearch2200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "search3": (options: Parameters<OpenSubsonic["search3"]>[0]) => HttpClientRequest.get("/rest/search3").pipe(
      HttpClientRequest.setUrlParams({ "query": options.params["query"] as any, "artistCount": options.params["artistCount"] as any, "artistOffset": options.params["artistOffset"] as any, "albumCount": options.params["albumCount"] as any, "albumOffset": options.params["albumOffset"] as any, "songCount": options.params["songCount"] as any, "songOffset": options.params["songOffset"] as any, "musicFolderId": options.params["musicFolderId"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(Search3200),
      orElse: unexpectedStatus
    }))
    ),
    "postSearch3": (options: Parameters<OpenSubsonic["postSearch3"]>[0]) => HttpClientRequest.post("/rest/search3").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostSearch3200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "setRating": (options: Parameters<OpenSubsonic["setRating"]>[0]) => HttpClientRequest.get("/rest/setRating").pipe(
      HttpClientRequest.setUrlParams({ "id": options.params["id"] as any, "rating": options.params["rating"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(SetRating200),
      orElse: unexpectedStatus
    }))
    ),
    "postSetRating": (options: Parameters<OpenSubsonic["postSetRating"]>[0]) => HttpClientRequest.post("/rest/setRating").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostSetRating200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "star": (options: Parameters<OpenSubsonic["star"]>[0]) => HttpClientRequest.get("/rest/star").pipe(
      HttpClientRequest.setUrlParams({ "id": options?.params?.["id"] as any, "albumId": options?.params?.["albumId"] as any, "artistId": options?.params?.["artistId"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(Star200),
      orElse: unexpectedStatus
    }))
    ),
    "postStar": (options: Parameters<OpenSubsonic["postStar"]>[0]) => HttpClientRequest.post("/rest/star").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostStar200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "startScan": (options: Parameters<OpenSubsonic["startScan"]>[0]) => HttpClientRequest.get("/rest/startScan").pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(StartScan200),
      orElse: unexpectedStatus
    }))
    ),
    "postStartScan": (options: Parameters<OpenSubsonic["postStartScan"]>[0]) => HttpClientRequest.post("/rest/startScan").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostStartScan200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "stream": (options: Parameters<OpenSubsonic["stream"]>[0]) => HttpClientRequest.get("/rest/stream").pipe(
      HttpClientRequest.setUrlParams({ "id": options.params["id"] as any, "maxBitRate": options.params["maxBitRate"] as any, "format": options.params["format"] as any, "timeOffset": options.params["timeOffset"] as any, "size": options.params["size"] as any, "estimateContentLength": options.params["estimateContentLength"] as any, "converted": options.params["converted"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeBinary,
      orElse: unexpectedStatus
    }))
    ),
    "streamStream": (options) => HttpClientRequest.get("/rest/stream").pipe(
      HttpClientRequest.setUrlParams({ "id": options.params["id"] as any, "maxBitRate": options.params["maxBitRate"] as any, "format": options.params["format"] as any, "timeOffset": options.params["timeOffset"] as any, "size": options.params["size"] as any, "estimateContentLength": options.params["estimateContentLength"] as any, "converted": options.params["converted"] as any }),
      binaryRequest
    ),
    "postStream": (options: Parameters<OpenSubsonic["postStream"]>[0]) => HttpClientRequest.post("/rest/stream").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeBinary,
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "postStreamStream": (options) => HttpClientRequest.post("/rest/stream").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      binaryRequest
    ),
    "tokenInfo": (options: Parameters<OpenSubsonic["tokenInfo"]>[0]) => HttpClientRequest.get("/rest/tokenInfo").pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(TokenInfo200),
      "404": decodeVoidError("404"),
      orElse: unexpectedStatus
    }))
    ),
    "postTokenInfo": (options: Parameters<OpenSubsonic["postTokenInfo"]>[0]) => HttpClientRequest.post("/rest/tokenInfo").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostTokenInfo200),
      "404": decodeVoidError("404"),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "unstar": (options: Parameters<OpenSubsonic["unstar"]>[0]) => HttpClientRequest.get("/rest/unstar").pipe(
      HttpClientRequest.setUrlParams({ "id": options?.params?.["id"] as any, "albumId": options?.params?.["albumId"] as any, "artistId": options?.params?.["artistId"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(Unstar200),
      orElse: unexpectedStatus
    }))
    ),
    "postUnstar": (options: Parameters<OpenSubsonic["postUnstar"]>[0]) => HttpClientRequest.post("/rest/unstar").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostUnstar200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "updateInternetRadioStation": (options: Parameters<OpenSubsonic["updateInternetRadioStation"]>[0]) => HttpClientRequest.get("/rest/updateInternetRadioStation").pipe(
      HttpClientRequest.setUrlParams({ "id": options.params["id"] as any, "streamUrl": options.params["streamUrl"] as any, "name": options.params["name"] as any, "homepageUrl": options.params["homepageUrl"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(UpdateInternetRadioStation200),
      orElse: unexpectedStatus
    }))
    ),
    "postUpdateInternetRadioStation": (options: Parameters<OpenSubsonic["postUpdateInternetRadioStation"]>[0]) => HttpClientRequest.post("/rest/updateInternetRadioStation").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostUpdateInternetRadioStation200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "updatePlaylist": (options: Parameters<OpenSubsonic["updatePlaylist"]>[0]) => HttpClientRequest.get("/rest/updatePlaylist").pipe(
      HttpClientRequest.setUrlParams({ "playlistId": options.params["playlistId"] as any, "name": options.params["name"] as any, "comment": options.params["comment"] as any, "public": options.params["public"] as any, "songIdToAdd": options.params["songIdToAdd"] as any, "songIndexToRemove": options.params["songIndexToRemove"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(UpdatePlaylist200),
      orElse: unexpectedStatus
    }))
    ),
    "postUpdatePlaylist": (options: Parameters<OpenSubsonic["postUpdatePlaylist"]>[0]) => HttpClientRequest.post("/rest/updatePlaylist").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostUpdatePlaylist200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "updateShare": (options: Parameters<OpenSubsonic["updateShare"]>[0]) => HttpClientRequest.get("/rest/updateShare").pipe(
      HttpClientRequest.setUrlParams({ "id": options.params["id"] as any, "description": options.params["description"] as any, "expires": options.params["expires"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(UpdateShare200),
      orElse: unexpectedStatus
    }))
    ),
    "postUpdateShare": (options: Parameters<OpenSubsonic["postUpdateShare"]>[0]) => HttpClientRequest.post("/rest/updateShare").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostUpdateShare200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    ),
    "updateUser": (options: Parameters<OpenSubsonic["updateUser"]>[0]) => HttpClientRequest.get("/rest/updateUser").pipe(
      HttpClientRequest.setUrlParams({ "username": options.params["username"] as any, "password": options.params["password"] as any, "email": options.params["email"] as any, "ldapAuthenticated": options.params["ldapAuthenticated"] as any, "adminRole": options.params["adminRole"] as any, "settingsRole": options.params["settingsRole"] as any, "streamRole": options.params["streamRole"] as any, "jukeboxRole": options.params["jukeboxRole"] as any, "downloadRole": options.params["downloadRole"] as any, "uploadRole": options.params["uploadRole"] as any, "coverArtRole": options.params["coverArtRole"] as any, "commentRole": options.params["commentRole"] as any, "podcastRole": options.params["podcastRole"] as any, "shareRole": options.params["shareRole"] as any, "videoConversionRole": options.params["videoConversionRole"] as any, "musicFolderId": options.params["musicFolderId"] as any, "maxBitRate": options.params["maxBitRate"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(UpdateUser200),
      orElse: unexpectedStatus
    }))
    ),
    "postUpdateUser": (options: Parameters<OpenSubsonic["postUpdateUser"]>[0]) => HttpClientRequest.post("/rest/updateUser").pipe(
      HttpClientRequest.bodyUrlParams(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(PostUpdateUser200),
      "405": decodeVoidError("405"),
      orElse: unexpectedStatus
    }))
    )
  }
}

export interface OpenSubsonic<E = HttpClientError.HttpClientError, R = never> {
  readonly httpClient: HttpClient.HttpClient.With<E, R>
  /**
* Adds a message to the chat log.
*/
readonly "getAddChatMessage": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetAddChatMessageParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetAddChatMessage200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetAddChatMessageParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<GetAddChatMessage200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Adds a message to the chat log.
* 
* Adds a message to the chat log.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postAddChatMessage": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostAddChatMessageRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostAddChatMessage200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostAddChatMessageRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostAddChatMessage200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Changes the password of an existing user on the server.
* 
* Changes the password of an existing user on the server, using the following parameters. You can only change your own password unless you have admin privileges.
*/
readonly "changePassword": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof ChangePasswordParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<ChangePassword200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof ChangePasswordParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<ChangePassword200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Changes the password of an existing user on the server.
* 
* Changes the password of an existing user on the server, using the following parameters. You can only change your own password unless you have admin privileges.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postChangePassword": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostChangePasswordRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostChangePassword200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostChangePasswordRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostChangePassword200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Creates or updates a bookmark.
* 
* Creates or updates a bookmark (a position within a media file). Bookmarks are personal and not visible to other users.
*/
readonly "createBookmark": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof CreateBookmarkParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<CreateBookmark200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof CreateBookmarkParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<CreateBookmark200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Creates or updates a bookmark.
* 
* Creates or updates a bookmark (a position within a media file). Bookmarks are personal and not visible to other users.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postCreateBookmark": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostCreateBookmarkRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostCreateBookmark200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostCreateBookmarkRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostCreateBookmark200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Adds a new internet radio station.
* 
* Adds a new internet radio station. Only users with admin privileges are allowed to call this method.
*/
readonly "createInternetRadioStation": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof CreateInternetRadioStationParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<CreateInternetRadioStation200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof CreateInternetRadioStationParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<CreateInternetRadioStation200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Adds a new internet radio station.
* 
* Adds a new internet radio station. Only users with admin privileges are allowed to call this method.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postCreateInternetRadioStation": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostCreateInternetRadioStationRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostCreateInternetRadioStation200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostCreateInternetRadioStationRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostCreateInternetRadioStation200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Creates (or updates) a playlist.
*/
readonly "createPlaylist": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params?: typeof CreatePlaylistParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<CreatePlaylist200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params?: typeof CreatePlaylistParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<CreatePlaylist200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Creates (or updates) a playlist.
* 
* Creates (or updates) a playlist.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postCreatePlaylist": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostCreatePlaylistRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostCreatePlaylist200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostCreatePlaylistRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostCreatePlaylist200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Adds a new Podcast channel.
* 
* Adds a new Podcast channel. Note: The user must be authorized for Podcast administration (see Settings > Users > User is allowed to administrate Podcasts).
*/
readonly "createPodcastChannel": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof CreatePodcastChannelParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<CreatePodcastChannel200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof CreatePodcastChannelParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<CreatePodcastChannel200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Adds a new Podcast channel.
* 
* Adds a new Podcast channel. Note: The user must be authorized for Podcast administration (see Settings > Users > User is allowed to administrate Podcasts).
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postCreatePodcastChannel": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostCreatePodcastChannelRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostCreatePodcastChannel200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostCreatePodcastChannelRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostCreatePodcastChannel200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Creates a public URL that can be used by anyone to stream music or video from the server.
* 
* Creates a public URL that can be used by anyone to stream music or video from the server. The URL is short and suitable for posting on Facebook, Twitter etc. Note: The user must be authorized to share (see Settings > Users > User is allowed to share files with anyone). Since 1.6.0.
*/
readonly "createShare": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof CreateShareParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<CreateShare200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof CreateShareParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<CreateShare200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Creates a public URL that can be used by anyone to stream music or video from the server.
* 
* Creates a public URL that can be used by anyone to stream music or video from the server. The URL is short and suitable for posting on Facebook, Twitter etc. Note: The user must be authorized to share (see Settings > Users > User is allowed to share files with anyone). Since 1.6.0.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`).
*/
readonly "postCreateShare": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostCreateShareRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostCreateShare200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostCreateShareRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostCreateShare200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Creates a new user on the server.
*/
readonly "createUser": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof CreateUserParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<CreateUser200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof CreateUserParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<CreateUser200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Creates a new user on the server.
* 
* Creates a new user on the server.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postCreateUser": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostCreateUserRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostCreateUser200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostCreateUserRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostCreateUser200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Deletes a bookmark.
* 
* Deletes a bookmark (a position within a media file). Bookmarks are personal and not visible to other users.
*/
readonly "deleteBookmark": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof DeleteBookmarkParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<DeleteBookmark200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof DeleteBookmarkParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<DeleteBookmark200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Deletes a bookmark.
* 
* Deletes a bookmark (a position within a media file). Bookmarks are personal and not visible to other users.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postDeleteBookmark": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostDeleteBookmarkRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostDeleteBookmark200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostDeleteBookmarkRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostDeleteBookmark200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Deletes an existing internet radio station.
* 
* Deletes an existing internet radio station. Only users with admin privileges are allowed to call this method.
*/
readonly "deleteInternetRadioStation": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof DeleteInternetRadioStationParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<DeleteInternetRadioStation200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof DeleteInternetRadioStationParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<DeleteInternetRadioStation200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Deletes an existing internet radio station.
* 
* Deletes an existing internet radio station. Only users with admin privileges are allowed to call this method.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postDeleteInternetRadioStation": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostDeleteInternetRadioStationRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostDeleteInternetRadioStation200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostDeleteInternetRadioStationRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostDeleteInternetRadioStation200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Deletes a saved playlist.
*/
readonly "deletePlaylist": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof DeletePlaylistParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<DeletePlaylist200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof DeletePlaylistParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<DeletePlaylist200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Deletes a saved playlist.
* 
* Deletes a saved playlist.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postDeletePlaylist": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostDeletePlaylistRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostDeletePlaylist200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostDeletePlaylistRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostDeletePlaylist200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Deletes a Podcast channel.
* 
* Deletes a Podcast channel. Note: The user must be authorized for Podcast administration (see Settings > Users > User is allowed to administrate Podcasts).
*/
readonly "deletePodcastChannel": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof DeletePodcastChannelParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<DeletePodcastChannel200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof DeletePodcastChannelParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<DeletePodcastChannel200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Deletes a Podcast channel.
* 
* Deletes a Podcast channel. Note: The user must be authorized for Podcast administration (see Settings > Users > User is allowed to administrate Podcasts).
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postDeletePodcastChannel": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostDeletePodcastChannelRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostDeletePodcastChannel200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostDeletePodcastChannelRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostDeletePodcastChannel200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Deletes a Podcast episode.
* 
* Deletes a Podcast episode. Note: The user must be authorized for Podcast administration (see Settings > Users > User is allowed to administrate Podcasts).
*/
readonly "deletePodcastEpisode": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof DeletePodcastEpisodeParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<DeletePodcastEpisode200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof DeletePodcastEpisodeParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<DeletePodcastEpisode200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Deletes a Podcast episode.
* 
* Deletes a Podcast episode. Note: The user must be authorized for Podcast administration (see Settings > Users > User is allowed to administrate Podcasts).
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postDeletePodcastEpisode": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostDeletePodcastEpisodeRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostDeletePodcastEpisode200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostDeletePodcastEpisodeRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostDeletePodcastEpisode200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Deletes an existing share.
* 
* Deletes an existing share
*/
readonly "deleteShare": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof DeleteShareParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<DeleteShare200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof DeleteShareParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<DeleteShare200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Deletes an existing share.
* 
* Deletes an existing share.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postDeleteShare": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostDeleteShareRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostDeleteShare200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostDeleteShareRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostDeleteShare200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Deletes an existing user on the server.
*/
readonly "deleteUser": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof DeleteUserParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<DeleteUser200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof DeleteUserParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<DeleteUser200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Deletes an existing user on the server.
* 
* Deletes an existing user on the server.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postDeleteUser": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostDeleteUserRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostDeleteUser200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostDeleteUserRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostDeleteUser200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Downloads a given media file.
* 
* Downloads a given media file. Similar to stream, but this method returns the original media data without transcoding or downsampling.
*/
readonly "download": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof DownloadParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<Uint8Array, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof DownloadParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<Uint8Array, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Downloads a given media file.
* 
* Downloads a given media file. Similar to stream, but this method returns the original media data without transcoding or downsampling.
*/
readonly "downloadStream": (options: { readonly params: typeof DownloadParams.Encoded }) => Stream.Stream<Uint8Array, E | HttpClientError.HttpClientError, R>
  /**
* Downloads a given media file.
* 
* Downloads a given media file. Similar to stream, but this method returns the original media data without transcoding or downsampling.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postDownload": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostDownloadRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<Uint8Array, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostDownloadRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<Uint8Array, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Downloads a given media file.
* 
* Downloads a given media file. Similar to stream, but this method returns the original media data without transcoding or downsampling.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postDownloadStream": (options: { readonly payload: typeof PostDownloadRequestFormUrlEncoded.Encoded }) => Stream.Stream<Uint8Array, E | HttpClientError.HttpClientError, R>
  /**
* Request the server to start downloading a given Podcast episode.
* 
* Request the server to start downloading a given Podcast episode. Note: The user must be authorized for Podcast administration (see Settings > Users > User is allowed to administrate Podcasts).
*/
readonly "downloadPodcastEpisode": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof DownloadPodcastEpisodeParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<DownloadPodcastEpisode200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof DownloadPodcastEpisodeParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<DownloadPodcastEpisode200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Request the server to start downloading a given Podcast episode.
* 
* Request the server to start downloading a given Podcast episode. Note: The user must be authorized for Podcast administration (see Settings > Users > User is allowed to administrate Podcasts).
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postDownloadPodcastEpisode": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostDownloadPodcastEpisodeRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostDownloadPodcastEpisode200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostDownloadPodcastEpisodeRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostDownloadPodcastEpisode200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Finds a sonic path between two songs based on audio similarity.
* 
* Finds a path of songs connecting a start song to an end song, navigating through audio similarity space. Each song in the path includes its normalized similarity score from the start song.
*/
readonly "findSonicPath": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof FindSonicPathParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<FindSonicPath200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof FindSonicPathParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<FindSonicPath200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Finds a sonic path between two songs based on audio similarity.
* 
* Finds a path of songs connecting a start song to an end song, navigating through audio similarity space. Each song in the path includes its normalized similarity score from the start song.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postFindSonicPath": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostFindSonicPathRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostFindSonicPath200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostFindSonicPathRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostFindSonicPath200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns details for an album.
* 
* Returns details for an album, including a list of songs. This method organizes music according to ID3 tags.
*/
readonly "getAlbum": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetAlbumParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetAlbum200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetAlbumParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<GetAlbum200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns details for an album.
* 
* Returns details for an album, including a list of songs. This method organizes music according to ID3 tags.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetAlbum": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetAlbumRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetAlbum200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetAlbumRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetAlbum200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns album info.
* 
* Returns album notes, image URLs etc, using data from last.fm.
*/
readonly "getAlbumInfo": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetAlbumInfoParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetAlbumInfo200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetAlbumInfoParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<GetAlbumInfo200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns album info.
* 
* Returns album notes, image URLs etc, using data from last.fm.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetAlbumInfo": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetAlbumInfoRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetAlbumInfo200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetAlbumInfoRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetAlbumInfo200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns album info (v2).
* 
* Similar to getAlbumInfo, but organizes music according to ID3 tags.
*/
readonly "getAlbumInfo2": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetAlbumInfo2Params.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetAlbumInfo2200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetAlbumInfo2Params.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<GetAlbumInfo2200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns album info (v2).
* 
* Similar to getAlbumInfo, but organizes music according to ID3 tags.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetAlbumInfo2": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetAlbumInfo2RequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetAlbumInfo2200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetAlbumInfo2RequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetAlbumInfo2200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns a list of random, newest, highest rated etc. albums.
* 
* Returns a list of random, newest, highest rated etc. albums. Similar to the album lists on the home page of the Subsonic web interface.
*/
readonly "getAlbumList": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetAlbumListParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetAlbumList200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetAlbumListParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<GetAlbumList200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns a list of random, newest, highest rated etc. albums.
* 
* Returns a list of random, newest, highest rated etc. albums. Similar to the album lists on the home page of the Subsonic web interface.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetAlbumList": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetAlbumListRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetAlbumList200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetAlbumListRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetAlbumList200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns a list of random, newest, highest rated etc. albums (v2).
* 
* Similar to `getAlbumList`, but organizes music according to ID3 tags.
*/
readonly "getAlbumList2": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetAlbumList2Params.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetAlbumList2200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetAlbumList2Params.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<GetAlbumList2200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns a list of random, newest, highest rated etc. albums (v2).
* 
* Similar to `getAlbumList`, but organizes music according to ID3 tags.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetAlbumList2": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetAlbumList2RequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetAlbumList2200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetAlbumList2RequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetAlbumList2200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns details for an artist.
* 
* Returns details for an artist, including a list of albums. This method organizes music according to ID3 tags.
*/
readonly "getArtist": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetArtistParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetArtist200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetArtistParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<GetArtist200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns details for an artist.
* 
* Returns details for an artist, including a list of albums. This method organizes music according to ID3 tags.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetArtist": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetArtistRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetArtist200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetArtistRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetArtist200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns artist info.
* 
* Returns artist info with biography, image URLs and similar artists, using data from last.fm.
*/
readonly "getArtistInfo": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetArtistInfoParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetArtistInfo200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetArtistInfoParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<GetArtistInfo200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns artist info.
* 
* Returns artist info with biography, image URLs and similar artists, using data from last.fm.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetArtistInfo": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetArtistInfoRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetArtistInfo200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetArtistInfoRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetArtistInfo200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns artist info (v2).
* 
* Similar to `getArtistInfo`, but organizes music according to ID3 tags.
*/
readonly "getArtistInfo2": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetArtistInfo2Params.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetArtistInfo2200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetArtistInfo2Params.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<GetArtistInfo2200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns artist info (v2).
* 
* Similar to `getArtistInfo`, but organizes music according to ID3 tags.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetArtistInfo2": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetArtistInfo2RequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetArtistInfo2200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetArtistInfo2RequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetArtistInfo2200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns all artists.
* 
* Similar to `getIndexes`, but organizes music according to ID3 tags.
*/
readonly "getArtists": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params?: typeof GetArtistsParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetArtists200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params?: typeof GetArtistsParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetArtists200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns all artists.
* 
* Similar to `getIndexes`, but organizes music according to ID3 tags.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetArtists": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetArtistsRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetArtists200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetArtistsRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetArtists200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns the avatar (personal image) for a user.
*/
readonly "getAvatar": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetAvatarParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<Uint8Array, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetAvatarParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<Uint8Array, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns the avatar (personal image) for a user.
*/
readonly "getAvatarStream": (options: { readonly params: typeof GetAvatarParams.Encoded }) => Stream.Stream<Uint8Array, E | HttpClientError.HttpClientError, R>
  /**
* Returns the avatar (personal image) for a user.
* 
* Returns the avatar (personal image) for a user.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetAvatar": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetAvatarRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<Uint8Array, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetAvatarRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<Uint8Array, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns the avatar (personal image) for a user.
* 
* Returns the avatar (personal image) for a user.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetAvatarStream": (options: { readonly payload: typeof PostGetAvatarRequestFormUrlEncoded.Encoded }) => Stream.Stream<Uint8Array, E | HttpClientError.HttpClientError, R>
  /**
* Returns all bookmarks for this user.
* 
* Returns all bookmarks for this user. A bookmark is a position within a certain media file.
*/
readonly "getBookmarks": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<GetBookmarks200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetBookmarks200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns all bookmarks for this user.
* 
* Returns all bookmarks for this user. A bookmark is a position within a certain media file.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetBookmarks": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetBookmarksRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetBookmarks200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetBookmarksRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetBookmarks200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns captions (subtitles) for a video.
* 
* Returns captions (subtitles) for a video. Use `getVideoInfo` to get a list of available captions.
*/
readonly "getCaptions": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetCaptionsParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<Uint8Array, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetCaptionsParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<Uint8Array, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns captions (subtitles) for a video.
* 
* Returns captions (subtitles) for a video. Use `getVideoInfo` to get a list of available captions.
*/
readonly "getCaptionsStream": (options: { readonly params: typeof GetCaptionsParams.Encoded }) => Stream.Stream<Uint8Array, E | HttpClientError.HttpClientError, R>
  /**
* Returns captions (subtitles) for a video.
* 
* Returns captions (subtitles) for a video. Use `getVideoInfo` to get a list of available captions.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetCaptions": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetCaptionsRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<Uint8Array, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetCaptionsRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<Uint8Array, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns captions (subtitles) for a video.
* 
* Returns captions (subtitles) for a video. Use `getVideoInfo` to get a list of available captions.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetCaptionsStream": (options: { readonly payload: typeof PostGetCaptionsRequestFormUrlEncoded.Encoded }) => Stream.Stream<Uint8Array, E | HttpClientError.HttpClientError, R>
  /**
* Returns the current visible (non-expired) chat messages.
*/
readonly "getChatMessages": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<GetChatMessages200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetChatMessages200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns the current visible (non-expired) chat messages.
* 
* Returns the current visible (non-expired) chat messages.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetChatMessages": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetChatMessagesRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetChatMessages200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetChatMessagesRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetChatMessages200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns a cover art image.
*/
readonly "getCoverArt": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetCoverArtParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<Uint8Array, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetCoverArtParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<Uint8Array, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns a cover art image.
*/
readonly "getCoverArtStream": (options: { readonly params: typeof GetCoverArtParams.Encoded }) => Stream.Stream<Uint8Array, E | HttpClientError.HttpClientError, R>
  /**
* Returns a cover art image.
* 
* Returns a cover art image.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetCoverArt": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetCoverArtRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<Uint8Array, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetCoverArtRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<Uint8Array, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns a cover art image.
* 
* Returns a cover art image.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetCoverArtStream": (options: { readonly payload: typeof PostGetCoverArtRequestFormUrlEncoded.Encoded }) => Stream.Stream<Uint8Array, E | HttpClientError.HttpClientError, R>
  /**
* Returns all genres.
*/
readonly "getGenres": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<GetGenres200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetGenres200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns all genres.
* 
* Returns all genres.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetGenres": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetGenresRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetGenres200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetGenresRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetGenres200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns an indexed structure of all artists.
*/
readonly "getIndexes": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params?: typeof GetIndexesParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetIndexes200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params?: typeof GetIndexesParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetIndexes200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns an indexed structure of all artists.
* 
* Returns an indexed structure of all artists.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetIndexes": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetIndexesRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetIndexes200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetIndexesRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetIndexes200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns all internet radio stations.
* 
* Returns all internet radio stations. Takes no extra parameters.
*/
readonly "getInternetRadioStations": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<GetInternetRadioStations200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetInternetRadioStations200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns all internet radio stations.
* 
* Returns all internet radio stations. Takes no extra parameters.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetInternetRadioStations": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetInternetRadioStationsRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetInternetRadioStations200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetInternetRadioStationsRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetInternetRadioStations200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Get details about the software license.
*/
readonly "getLicense": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<GetLicense200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetLicense200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get details about the software license.
* 
* Get details about the software license.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetLicense": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetLicenseRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetLicense200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetLicenseRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetLicense200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Searches for and returns lyrics for a given song.
*/
readonly "getLyrics": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params?: typeof GetLyricsParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetLyrics200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params?: typeof GetLyricsParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetLyrics200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Searches for and returns lyrics for a given song.
* 
* Searches for and returns lyrics for a given song.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetLyrics": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetLyricsRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetLyrics200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetLyricsRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetLyrics200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Add support for synchronized lyrics, multiple languages, and retrieval by song ID.
* 
* OpenSubsonic extension name `songLyrics` (As returned by `getOpenSubsonicExtensions`). Retrieves all structured lyrics from the server for a given song. The lyrics can come from embedded tags (SYLT/USLT), LRC file/text file, or any other external source.
*/
readonly "getLyricsBySongId": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetLyricsBySongIdParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetLyricsBySongId200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"404", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetLyricsBySongIdParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<GetLyricsBySongId200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"404", undefined>, R>;
  }
  /**
* Add support for synchronized lyrics, multiple languages, and retrieval by song ID.
* 
* OpenSubsonic extension name `songLyrics` (As returned by `getOpenSubsonicExtensions`). Retrieves all structured lyrics from the server for a given song. The lyrics can come from embedded tags (SYLT/USLT), LRC file/text file, or any other external source.
*/
readonly "postGetLyricsBySongId": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetLyricsBySongIdRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetLyricsBySongId200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"404", undefined> | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetLyricsBySongIdRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetLyricsBySongId200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"404", undefined> | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns a listing of all files in a music directory.
* 
* Returns a listing of all files in a music directory. Typically used to get list of albums for an artist, or list of songs for an album.
*/
readonly "getMusicDirectory": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetMusicDirectoryParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetMusicDirectory200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetMusicDirectoryParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<GetMusicDirectory200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns a listing of all files in a music directory.
* 
* Returns a listing of all files in a music directory. Typically used to get list of albums for an artist, or list of songs for an album.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetMusicDirectory": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetMusicDirectoryRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetMusicDirectory200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetMusicDirectoryRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetMusicDirectory200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns all configured top-level music folders.
* 
* Returns all configured top-level music folders. Takes no extra parameters.
*/
readonly "getMusicFolders": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<GetMusicFolders200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetMusicFolders200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns all configured top-level music folders.
* 
* Returns all configured top-level music folders. Takes no extra parameters.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetMusicFolders": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetMusicFoldersRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetMusicFolders200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetMusicFoldersRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetMusicFolders200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns the most recently published Podcast episodes.
*/
readonly "getNewestPodcasts": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params?: typeof GetNewestPodcastsParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetNewestPodcasts200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params?: typeof GetNewestPodcastsParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetNewestPodcasts200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns the most recently published Podcast episodes.
* 
* Returns the most recently published Podcast episodes.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetNewestPodcasts": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetNewestPodcastsRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetNewestPodcasts200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetNewestPodcastsRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetNewestPodcasts200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns what is currently being played by all users.
* 
* Returns what is currently being played by all users. Takes no extra parameters.
*/
readonly "getNowPlaying": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<GetNowPlaying200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetNowPlaying200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns what is currently being played by all users.
* 
* Returns what is currently being played by all users. Takes no extra parameters.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetNowPlaying": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetNowPlayingRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetNowPlaying200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetNowPlayingRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetNowPlaying200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* List the OpenSubsonic extensions supported by this server.
*/
readonly "getOpenSubsonicExtensions": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<GetOpenSubsonicExtensions200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetOpenSubsonicExtensions200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* List the OpenSubsonic extensions supported by this server.
* 
* List the OpenSubsonic extensions supported by this server.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetOpenSubsonicExtensions": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetOpenSubsonicExtensionsRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetOpenSubsonicExtensions200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetOpenSubsonicExtensionsRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetOpenSubsonicExtensions200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns a listing of files in a saved playlist.
*/
readonly "getPlaylist": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetPlaylistParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetPlaylist200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetPlaylistParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<GetPlaylist200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns a listing of files in a saved playlist.
* 
* Returns a listing of files in a saved playlist.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetPlaylist": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetPlaylistRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetPlaylist200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetPlaylistRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetPlaylist200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns all playlists a user is allowed to play.
*/
readonly "getPlaylists": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params?: typeof GetPlaylistsParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetPlaylists200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params?: typeof GetPlaylistsParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetPlaylists200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns all playlists a user is allowed to play.
* 
* Returns all playlists a user is allowed to play.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetPlaylists": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetPlaylistsRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetPlaylists200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetPlaylistsRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetPlaylists200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns the state of the play queue for this user.
* 
* Returns the state of the play queue for this user (as set by savePlayQueue). This includes the tracks in the play queue, the currently playing track, and the position within this track. Typically used to allow a user to move between different clients/apps while retaining the same play queue (for instance when listening to an audio book).
*/
readonly "getPlayQueue": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<GetPlayQueue200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetPlayQueue200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns the state of the play queue for this user.
* 
* Returns the state of the play queue for this user (as set by savePlayQueue). This includes the tracks in the play queue, the currently playing track, and the position within this track. Typically used to allow a user to move between different clients/apps while retaining the same play queue (for instance when listening to an audio book).
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetPlayQueue": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetPlayQueueRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetPlayQueue200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetPlayQueueRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetPlayQueue200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns the state of the play queue for this user, using queue index.
* 
* Returns the state of the play queue for this user (as set by savePlayQueue). This includes the tracks in the play queue, the currently playing track, and the position within this track. Typically used to allow a user to move between different clients/apps while retaining the same play queue (for instance when listening to an audio book).
*/
readonly "getPlayQueueByIndex": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<GetPlayQueueByIndex200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetPlayQueueByIndex200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns the state of the play queue for this user.
* 
* Returns the state of the play queue for this user (as set by savePlayQueue). This includes the tracks in the play queue, the currently playing track, and the position within this track. Typically used to allow a user to move between different clients/apps while retaining the same play queue (for instance when listening to an audio book).
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetPlayQueueByIndex": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetPlayQueueByIndexRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetPlayQueueByIndex200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetPlayQueueByIndexRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetPlayQueueByIndex200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Get Transcode Decision
* 
* Returns a transcode decision for a given media file.
*/
readonly "getTranscodeDecision": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetTranscodeDecisionParams.Encoded; readonly payload: typeof GetTranscodeDecisionRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetTranscodeDecision200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetTranscodeDecisionParams.Encoded; readonly payload: typeof GetTranscodeDecisionRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<GetTranscodeDecision200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get Transcoded Stream
* 
* Returns a transcoded media stream. Clients should not try to reconstruct the `transcodeParams`. Instead, they must use the `transcodeParams` provided in the response of the `getTranscodeDecision` endpoint.
*/
readonly "getTranscodeStream": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetTranscodeStreamParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<Uint8Array, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"400", undefined> | OpenSubsonicError<"401", undefined> | OpenSubsonicError<"404", undefined> | OpenSubsonicError<"500", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetTranscodeStreamParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<Uint8Array, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"400", undefined> | OpenSubsonicError<"401", undefined> | OpenSubsonicError<"404", undefined> | OpenSubsonicError<"500", undefined>, R>;
  }
  /**
* Get Transcoded Stream
* 
* Returns a transcoded media stream. Clients should not try to reconstruct the `transcodeParams`. Instead, they must use the `transcodeParams` provided in the response of the `getTranscodeDecision` endpoint.
*/
readonly "getTranscodeStreamStream": (options: { readonly params: typeof GetTranscodeStreamParams.Encoded }) => Stream.Stream<Uint8Array, E | HttpClientError.HttpClientError, R>
  /**
* Returns details for a podcast episode.
* 
* OpenSubsonic extension name getPodcastEpisode (As returned by `getOpenSubsonicExtensions`). Returns details for a podcast episode.
*/
readonly "getPodcastEpisode": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetPodcastEpisodeParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetPodcastEpisode200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"404", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetPodcastEpisodeParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<GetPodcastEpisode200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"404", undefined>, R>;
  }
  /**
* Returns details for a podcast episode.
* 
* OpenSubsonic extension name `getPodcastEpisode` (As returned by `getOpenSubsonicExtensions`). Returns details for a podcast episode.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetPodcastEpisode": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetPodcastEpisodeRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetPodcastEpisode200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"404", undefined> | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetPodcastEpisodeRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetPodcastEpisode200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"404", undefined> | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns all Podcast channels the server subscribes to, and (optionally) their episodes.
* 
* Returns all Podcast channels the server subscribes to, and (optionally) their episodes. This method can also be used to return details for only one channel - refer to the id parameter. A typical use case for this method would be to first retrieve all channels without episodes, and then retrieve all episodes for the single channel the user selects.
*/
readonly "getPodcasts": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params?: typeof GetPodcastsParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetPodcasts200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params?: typeof GetPodcastsParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetPodcasts200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns all Podcast channels the server subscribes to, and (optionally) their episodes.
* 
* Returns all Podcast channels the server subscribes to, and (optionally) their episodes. This method can also be used to return details for only one channel - refer to the id parameter. A typical use case for this method would be to first retrieve all channels without episodes, and then retrieve all episodes for the single channel the user selects.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetPodcasts": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetPodcastsRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetPodcasts200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetPodcastsRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetPodcasts200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns random songs matching the given criteria.
*/
readonly "getRandomSongs": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params?: typeof GetRandomSongsParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetRandomSongs200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params?: typeof GetRandomSongsParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetRandomSongs200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns random songs matching the given criteria.
* 
* Returns random songs matching the given criteria.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetRandomSongs": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetRandomSongsRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetRandomSongs200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetRandomSongsRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetRandomSongs200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns the current status for media library scanning.
* 
* Returns the current status for media library scanning. Takes no extra parameters.
*/
readonly "getScanStatus": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<GetScanStatus200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetScanStatus200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns the current status for media library scanning.
* 
* Returns the current status for media library scanning. Takes no extra parameters.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetScanStatus": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetScanStatusRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetScanStatus200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetScanStatusRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetScanStatus200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns information about shared media this user is allowed to manage.
* 
* Returns information about shared media this user is allowed to manage. Takes no extra parameters.
*/
readonly "getShares": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<GetShares200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetShares200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns information about shared media this user is allowed to manage.
* 
* Returns information about shared media this user is allowed to manage. Takes no extra parameters.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetShares": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetSharesRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetShares200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetSharesRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetShares200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns a random collection of songs from the given artist and similar artists.
* 
* Returns a random collection of songs from the given artist and similar artists, using data from last.fm. Typically used for artist radio features.
*/
readonly "getSimilarSongs": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetSimilarSongsParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetSimilarSongs200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetSimilarSongsParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<GetSimilarSongs200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns a random collection of songs from the given artist and similar artists.
* 
* Returns a random collection of songs from the given artist and similar artists, using data from last.fm. Typically used for artist radio features.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetSimilarSongs": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetSimilarSongsRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetSimilarSongs200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetSimilarSongsRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetSimilarSongs200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns a random collection of songs from the given artist and similar artists (v2).
* 
* Similar to `getSimilarSongs`, but organizes music according to ID3 tags.
*/
readonly "getSimilarSongs2": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetSimilarSongs2Params.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetSimilarSongs2200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetSimilarSongs2Params.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<GetSimilarSongs2200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns a random collection of songs from the given artist and similar artists (v2).
* 
* Similar to `getSimilarSongs`, but organizes music according to ID3 tags.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetSimilarSongs2": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetSimilarSongs2RequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetSimilarSongs2200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetSimilarSongs2RequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetSimilarSongs2200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns similar tracks based on sonic (audio) analysis.
* 
* Returns tracks that are sonically similar to a given track, based on audio analysis. Each result includes its normalized similarity score from the query track.
*/
readonly "getSonicSimilarTracks": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetSonicSimilarTracksParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetSonicSimilarTracks200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetSonicSimilarTracksParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<GetSonicSimilarTracks200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns similar tracks based on sonic (audio) analysis.
* 
* Returns tracks that are sonically similar to a given track, based on audio analysis. Each result includes its normalized similarity score from the query track.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetSonicSimilarTracks": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetSonicSimilarTracksRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetSonicSimilarTracks200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetSonicSimilarTracksRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetSonicSimilarTracks200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns details for a song.
*/
readonly "getSong": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetSongParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetSong200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetSongParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<GetSong200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns details for a song.
* 
* Returns details for a song.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetSong": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetSongRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetSong200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetSongRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetSong200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns songs in a given genre.
*/
readonly "getSongsByGenre": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetSongsByGenreParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetSongsByGenre200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetSongsByGenreParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<GetSongsByGenre200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns songs in a given genre.
* 
* Returns songs in a given genre.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetSongsByGenre": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetSongsByGenreRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetSongsByGenre200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetSongsByGenreRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetSongsByGenre200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns starred songs, albums and artists.
*/
readonly "getStarred": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params?: typeof GetStarredParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetStarred200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params?: typeof GetStarredParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetStarred200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns starred songs, albums and artists.
* 
* Returns starred songs, albums and artists.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetStarred": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetStarredRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetStarred200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetStarredRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetStarred200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns starred songs, albums and artists.
* 
* Similar to `getStarred`, but organizes music according to ID3 tags.
*/
readonly "getStarred2": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params?: typeof GetStarred2Params.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetStarred2200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params?: typeof GetStarred2Params.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetStarred2200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns starred songs, albums and artists.
* 
* Similar to `getStarred`, but organizes music according to ID3 tags.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetStarred2": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetStarred2RequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetStarred2200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetStarred2RequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetStarred2200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns top songs for the given artist.
* 
* Returns top songs for the given artist, using data from last.fm.
*/
readonly "getTopSongs": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params?: typeof GetTopSongsParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetTopSongs200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params?: typeof GetTopSongsParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetTopSongs200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns top songs for the given artist.
* 
* Returns top songs for the given artist, using data from last.fm.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetTopSongs": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetTopSongsRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetTopSongs200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetTopSongsRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetTopSongs200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Get details about a given user, including which authorization roles and folder access it has.
* 
* Get details about a given user, including which authorization roles and folder access it has. Can be used to enable/disable certain features in the client, such as jukebox control.
*/
readonly "getUser": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetUserParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetUser200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetUserParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<GetUser200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get details about a given user, including which authorization roles and folder access it has.
* 
* Get details about a given user, including which authorization roles and folder access it has. Can be used to enable/disable certain features in the client, such as jukebox control.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetUser": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetUserRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetUser200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetUserRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetUser200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Get details about all users, including which authorization roles and folder access they have
* 
* Get details about all users, including which authorization roles and folder access they have. Only users with admin privileges are allowed to call this method.
*/
readonly "getUsers": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<GetUsers200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetUsers200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get details about all users, including which authorization roles and folder access they have
* 
* Get details about all users, including which authorization roles and folder access they have. Only users with admin privileges are allowed to call this method.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetUsers": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetUsersRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetUsers200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetUsersRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetUsers200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns details for a video.
* 
* Returns details for a video, including information about available audio tracks, subtitles (captions) and conversions.
*/
readonly "getVideoInfo": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetVideoInfoParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetVideoInfo200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof GetVideoInfoParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<GetVideoInfo200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns details for a video.
* 
* Returns details for a video, including information about available audio tracks, subtitles (captions) and conversions.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetVideoInfo": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetVideoInfoRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetVideoInfo200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetVideoInfoRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetVideoInfo200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns all video files.
*/
readonly "getVideos": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<GetVideos200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetVideos200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns all video files.
* 
* Returns all video files.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postGetVideos": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetVideosRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostGetVideos200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostGetVideosRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostGetVideos200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Downloads a given media file (HLS).
* 
* Creates an HLS (HTTP Live Streaming) playlist used for streaming video or audio. HLS is a streaming protocol implemented by Apple and works by breaking the overall stream into a sequence of small HTTP-based file downloads. It’s supported by iOS and newer versions of Android. This method also supports adaptive bitrate streaming, see the bitRate parameter.
*/
readonly "hlsM3U8": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof HlsM3U8Params.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<void, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof HlsM3U8Params.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<void, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Downloads a given media file (HLS).
* 
* Creates an HLS (HTTP Live Streaming) playlist used for streaming video or audio. HLS is a streaming protocol implemented by Apple and works by breaking the overall stream into a sequence of small HTTP-based file downloads. It’s supported by iOS and newer versions of Android. This method also supports adaptive bitrate streaming, see the bitRate parameter.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postHlsM3U8": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostHlsM3U8RequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<void, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostHlsM3U8RequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<void, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Controls the jukebox, i.e., playback directly on the server’s audio hardware.
* 
* Controls the jukebox, i.e., playback directly on the server’s audio hardware. Note: The user must be authorized to control the jukebox (see Settings > Users > User is allowed to play files in jukebox mode).
*/
readonly "jukeboxControl": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof JukeboxControlParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<JukeboxControl200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof JukeboxControlParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<JukeboxControl200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Controls the jukebox, i.e., playback directly on the server’s audio hardware.
* 
* Controls the jukebox, i.e., playback directly on the server’s audio hardware. Note: The user must be authorized to control the jukebox (see Settings > Users > User is allowed to play files in jukebox mode).
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postJukeboxControl": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostJukeboxControlRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostJukeboxControl200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostJukeboxControlRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostJukeboxControl200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Used to test connectivity with the server.
* 
* Test connectivity with the server.
*/
readonly "ping": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<Ping200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<Ping200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Used to test connectivity with the server.
* 
* Test connectivity with the server.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postPing": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostPingRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostPing200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostPingRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostPing200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Requests the server to check for new Podcast episodes.
* 
* Requests the server to check for new Podcast episodes. Note: The user must be authorized for Podcast administration (see Settings > Users > User is allowed to administrate Podcasts).
*/
readonly "refreshPodcasts": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<RefreshPodcasts200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<RefreshPodcasts200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Requests the server to check for new Podcast episodes.
* 
* Requests the server to check for new Podcast episodes. Note: The user must be authorized for Podcast administration (see Settings > Users > User is allowed to administrate Podcasts).
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postRefreshPodcasts": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostRefreshPodcastsRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostRefreshPodcasts200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostRefreshPodcastsRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostRefreshPodcasts200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Reports playback timeline state for a song.
* 
* OpenSubsonic extension name `playbackReport` (As returned by `getOpenSubsonicExtensions`). Reports playback timeline state for a song.
*/
readonly "reportPlayback": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof ReportPlaybackParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<ReportPlayback200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"404", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof ReportPlaybackParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<ReportPlayback200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"404", undefined>, R>;
  }
  /**
* Reports playback timeline state for a song.
* 
* OpenSubsonic extension name `playbackReport` (As returned by `getOpenSubsonicExtensions`). Reports playback timeline state for a song.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postReportPlayback": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostReportPlaybackRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostReportPlayback200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"404", undefined> | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostReportPlaybackRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostReportPlayback200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"404", undefined> | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Saves the state of the play queue for this user.
* 
* Saves the state of the play queue for this user. This includes the tracks in the play queue, the currently playing track, and the position within this track. Typically used to allow a user to move between different clients/apps while retaining the same play queue (for instance when listening to an audio book). `id` is optional. Send a call without any parameters to clear the currently saved queue.
*/
readonly "savePlayQueue": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params?: typeof SavePlayQueueParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<SavePlayQueue200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params?: typeof SavePlayQueueParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<SavePlayQueue200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Saves the state of the play queue for this user.
* 
* Saves the state of the play queue for this user. This includes the tracks in the play queue, the currently playing track, and the position within this track. Typically used to allow a user to move between different clients/apps while retaining the same play queue (for instance when listening to an audio book). `id` is optional. Send a call without any parameters to clear the currently saved queue.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postSavePlayQueue": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostSavePlayQueueRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostSavePlayQueue200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostSavePlayQueueRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostSavePlayQueue200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Saves the state of the play queue for this user, using queue index.
* 
* Saves the state of the play queue for this user. This includes the tracks in the play queue, the currently playing track, and the position within this track. Typically used to allow a user to move between different clients/apps while retaining the same play queue (for instance when listening to an audio book). `id` is optional. Send a call without any parameters to clear the currently saved queue.
*/
readonly "savePlayQueueByIndex": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params?: typeof SavePlayQueueByIndexParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<SavePlayQueueByIndex200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params?: typeof SavePlayQueueByIndexParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<SavePlayQueueByIndex200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Saves the state of the play queue for this user.
* 
* Saves the state of the play queue for this user. This includes the tracks in the play queue, the currently playing track, and the position within this track. Typically used to allow a user to move between different clients/apps while retaining the same play queue (for instance when listening to an audio book). `id` is optional. Send a call without any parameters to clear the currently saved queue.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postSavePlayQueueByIndex": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostSavePlayQueueByIndexRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostSavePlayQueueByIndex200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostSavePlayQueueByIndexRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostSavePlayQueueByIndex200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Registers the local playback of one or more media files.
* 
* Registers the local playback of one or more media files. Typically used when playing media that is cached on the client. This operation includes the following:
* 
* * “Scrobbles” the media files on last.fm if the user has configured his/her last.fm credentials on the server.
* * Updates the play count and last played timestamp for the media files. (Since 1.11.0)
* * Makes the media files appear in the “Now playing” page in the web app, and appear in the list of songs returned by getNowPlaying (Since 1.11.0)
* 
* Since 1.8.0 you may specify multiple id (and optionally time) parameters to scrobble multiple files.
*/
readonly "scrobble": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof ScrobbleParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<Scrobble200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof ScrobbleParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<Scrobble200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Registers the local playback of one or more media files.
* 
* Registers the local playback of one or more media files. Typically used when playing media that is cached on the client. This operation includes the following:
* 
* * “Scrobbles” the media files on last.fm if the user has configured his/her last.fm credentials on the server.
* * Updates the play count and last played timestamp for the media files. (Since 1.11.0)
* * Makes the media files appear in the “Now playing” page in the web app, and appear in the list of songs returned by getNowPlaying (Since 1.11.0)
* 
* Since 1.8.0 you may specify multiple id (and optionally time) parameters to scrobble multiple files.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postScrobble": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostScrobbleRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostScrobble200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostScrobbleRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostScrobble200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns a listing of files matching the given search criteria. Supports paging through the result.
* 
* Deprecated since 1.4.0, use search2 instead.
* 
* Returns a listing of files matching the given search criteria. Supports paging through the result.
*/
readonly "search": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params?: typeof SearchParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<Search200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params?: typeof SearchParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<Search200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns a listing of files matching the given search criteria. Supports paging through the result.
* 
* Deprecated since 1.4.0, use search2 instead.
* 
* Returns a listing of files matching the given search criteria. Supports paging through the result.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postSearch": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostSearchRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostSearch200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostSearchRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostSearch200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns a listing of files matching the given search criteria. Supports paging through the result. (v2)
* 
* Returns albums, artists and songs matching the given search criteria. Supports paging through the result.
*/
readonly "search2": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof Search2Params.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<Search2200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof Search2Params.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<Search2200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns a listing of files matching the given search criteria. Supports paging through the result. (v2)
* 
* Returns albums, artists and songs matching the given search criteria. Supports paging through the result.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postSearch2": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostSearch2RequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostSearch2200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostSearch2RequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostSearch2200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Returns albums, artists and songs matching the given search criteria. Supports paging through the result. (v3)
* 
* Returns albums, artists and songs matching the given search criteria. Supports paging through the result.
* 
* Music is organized according to ID3 tags.
*/
readonly "search3": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof Search3Params.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<Search3200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof Search3Params.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<Search3200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Returns albums, artists and songs matching the given search criteria. Supports paging through the result. (v3)
* 
* Returns albums, artists and songs matching the given search criteria. Supports paging through the result.
* 
* Music is organized according to ID3 tags.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postSearch3": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostSearch3RequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostSearch3200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostSearch3RequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostSearch3200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Sets the rating for a music file.
*/
readonly "setRating": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof SetRatingParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<SetRating200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof SetRatingParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<SetRating200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Sets the rating for a music file.
* 
* Sets the rating for a music file.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postSetRating": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostSetRatingRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostSetRating200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostSetRatingRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostSetRating200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Attaches a star to a song, album or artist.
*/
readonly "star": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params?: typeof StarParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<Star200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params?: typeof StarParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<Star200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Attaches a star to a song, album or artist.
* 
* Attaches a star to a song, album or artist.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postStar": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostStarRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostStar200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostStarRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostStar200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Initiates a rescan of the media libraries.
* 
* Initiates a rescan of the media libraries. Takes no extra parameters.
*/
readonly "startScan": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<StartScan200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<StartScan200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Initiates a rescan of the media libraries.
* 
* Initiates a rescan of the media libraries. Takes no extra parameters.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postStartScan": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostStartScanRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostStartScan200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostStartScanRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostStartScan200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Streams a given media file.
* 
* Streams a given media file.
* 
* OpenSubsonic servers must not count access to this endpoint as a play and increase playcount. Clients can use the Scrobble endpoint to indicate that a media is played ensuring proper data in all cases.
* 
* If the server support the Transcode Offet extension, then it must accept the timeOffset parameter for music too.
*/
readonly "stream": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof StreamParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<Uint8Array, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof StreamParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<Uint8Array, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Streams a given media file.
* 
* Streams a given media file.
* 
* OpenSubsonic servers must not count access to this endpoint as a play and increase playcount. Clients can use the Scrobble endpoint to indicate that a media is played ensuring proper data in all cases.
* 
* If the server support the Transcode Offet extension, then it must accept the timeOffset parameter for music too.
*/
readonly "streamStream": (options: { readonly params: typeof StreamParams.Encoded }) => Stream.Stream<Uint8Array, E | HttpClientError.HttpClientError, R>
  /**
* Streams a given media file.
* 
* Streams a given media file.
* 
* OpenSubsonic servers must not count access to this endpoint as a play and increase playcount. Clients can use the Scrobble endpoint to indicate that a media is played ensuring proper data in all cases.
* 
* If the server supports the Transcode Offset extension, then it must accept the timeOffset parameter for music too.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postStream": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostStreamRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<Uint8Array, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostStreamRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<Uint8Array, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Streams a given media file.
* 
* Streams a given media file.
* 
* OpenSubsonic servers must not count access to this endpoint as a play and increase playcount. Clients can use the Scrobble endpoint to indicate that a media is played ensuring proper data in all cases.
* 
* If the server supports the Transcode Offset extension, then it must accept the timeOffset parameter for music too.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postStreamStream": (options: { readonly payload: typeof PostStreamRequestFormUrlEncoded.Encoded }) => Stream.Stream<Uint8Array, E | HttpClientError.HttpClientError, R>
  /**
* Returns information about an API key
* 
* OpenSubsonic extension name `apiKeyAuthentication` (As returned by `getOpenSubsonicExtensions`). Returns data about an API key.
*/
readonly "tokenInfo": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<TokenInfo200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"404", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<TokenInfo200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"404", undefined>, R>;
  }
  /**
* Returns information about an API key
* 
* OpenSubsonic extension name `apiKeyAuthentication` (As returned by `getOpenSubsonicExtensions`). Returns data about an API key.
*/
readonly "postTokenInfo": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostTokenInfoRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostTokenInfo200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"404", undefined> | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostTokenInfoRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostTokenInfo200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"404", undefined> | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Removes a star to a song, album or artist.
*/
readonly "unstar": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params?: typeof UnstarParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<Unstar200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params?: typeof UnstarParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<Unstar200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Removes a star to a song, album or artist.
* 
* Removes a star to a song, album or artist.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postUnstar": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostUnstarRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostUnstar200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostUnstarRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostUnstar200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Updates an existing internet radio station.
* 
* Updates an existing internet radio station. Only users with admin privileges are allowed to call this method.
*/
readonly "updateInternetRadioStation": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof UpdateInternetRadioStationParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<UpdateInternetRadioStation200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof UpdateInternetRadioStationParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<UpdateInternetRadioStation200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Updates an existing internet radio station.
* 
* Updates an existing internet radio station. Only users with admin privileges are allowed to call this method.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postUpdateInternetRadioStation": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostUpdateInternetRadioStationRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostUpdateInternetRadioStation200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostUpdateInternetRadioStationRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostUpdateInternetRadioStation200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Updates a playlist. Only the owner of a playlist is allowed to update it.
*/
readonly "updatePlaylist": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof UpdatePlaylistParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<UpdatePlaylist200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof UpdatePlaylistParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<UpdatePlaylist200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Updates a playlist. Only the owner of a playlist is allowed to update it.
* 
* Updates a playlist. Only the owner of a playlist is allowed to update it.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postUpdatePlaylist": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostUpdatePlaylistRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostUpdatePlaylist200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostUpdatePlaylistRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostUpdatePlaylist200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Updates the description and/or expiration date for an existing share.
*/
readonly "updateShare": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof UpdateShareParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<UpdateShare200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof UpdateShareParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<UpdateShare200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Updates the description and/or expiration date for an existing share.
* 
* Updates the description and/or expiration date for an existing share.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postUpdateShare": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostUpdateShareRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostUpdateShare200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostUpdateShareRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostUpdateShare200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
  /**
* Modifies an existing user on the server.
*/
readonly "updateUser": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof UpdateUserParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<UpdateUser200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params: typeof UpdateUserParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<UpdateUser200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Modifies an existing user on the server.
* 
* Modifies an existing user on the server.
* 
* Requires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)
*/
readonly "postUpdateUser": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostUpdateUserRequestFormUrlEncoded.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<PostUpdateUser200, Config>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof PostUpdateUserRequestFormUrlEncoded.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<PostUpdateUser200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError | OpenSubsonicError<"405", undefined>, R>;
  }
}

export interface OpenSubsonicError<Tag extends string, E> {
  readonly _tag: Tag
  readonly request: HttpClientRequest.HttpClientRequest
  readonly response: HttpClientResponse.HttpClientResponse
  readonly cause: E
}

class OpenSubsonicErrorImpl extends Data.Error<{
  _tag: string
  cause: any
  request: HttpClientRequest.HttpClientRequest
  response: HttpClientResponse.HttpClientResponse
}> {}

export const OpenSubsonicError = <Tag extends string, E>(
  tag: Tag,
  cause: E,
  response: HttpClientResponse.HttpClientResponse,
): OpenSubsonicError<Tag, E> =>
  new OpenSubsonicErrorImpl({
    _tag: tag,
    cause,
    response,
    request: response.request,
  }) as any

