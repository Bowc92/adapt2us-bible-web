# ADAPT2US Bible Shorts — initial integration
Zero paid APIs or dependencies. The initial feed contains four publisher-hosted illustrated Bible stories; these are not the cinematic competitor's videos and are not rehosted. Click-to-load embeds preserve publisher controls; offline playback is not available for these embeds. Scripture links use the existing reader and journal routes. No new personal storage, account bypass, or server endpoints. Existing account authorization must protect the new route on the hosted server.
 
## Acquisition
- Open Bible Stories: https://openbiblestories.org/create/ (CC BY-SA 4.0; attribution and share-alike for derivatives; remove trademark on modified works). English official playlist: https://www.youtube.com/playlist?list=PLa3_fZSWwn6BA0eElhJ1_xosy6P3nMeIb.
- Bible Scenes: https://bible-scenes.com/bible-scenes-license/ (CC BY 4.0; use free HD downloads only; record author, source URL and changes).
- Free Bible Media: https://freebiblemedia.com/information.html (original productions permitted; no bulk scraping or unmodified library redistribution). Obtain selected clips using publisher download controls; add narration and meaningful original editing.
- Jesus Film Project: https://www.jesusfilm.org/about/faq/ (use authorized embeds for qualifying free ministry use; written permission before modification, combination or commercial use). External source link only in initial version.
 
## Publish original shorts
Use FFmpeg installed on the existing host or workstation. Example (selected authorized footage and original recorded narration):
```sh
ffmpeg -i licensed-clip.mp4 -i original-narration.wav -vf "scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2,setsar=1" -map 0:v:0 -map 1:a:0 -c:v libx264 -pix_fmt yuv420p -c:a aac -movflags +faststart -shortest media/shorts/example.mp4
```
Before listing, review video and Scripture reference, ensure permission for all constituent media and narration, and record creator, source, license URL, and edits. Add a catalog object with type=local, id, file (basename.mp4), title, reference, slug, chapter, verse, provider, credit, sourceUrl, license, licenseUrl, reviewed=true. Do not publish raw stock files or private user data. Large media belongs on the existing media host, not in Git history. No paid tools authorized.
 
## Verification gates
Run node --test tests/shorts.test.mjs plus existing npm test. Check iOS Safari and Android Chrome, media fallback, journal links and hosted authentication (direct URL as well as normal navigation). Existing server and private release branch differ from public; port changes separately with backup and tests. Do not mark deployment or synchronization complete based on a commit alone. Likes, comments, per-user progress and offline videos are deliberately not implemented until account isolation and rights are validated.
