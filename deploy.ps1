# DhundhSafe one-command deploy: backend stack + Amplify frontend (S3 fallback)
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
if ($PSScriptRoot) { Set-Location $PSScriptRoot } # relative paths below assume the project folder
$Region = 'us-east-1'
$Stack = 'dhundhsafe'
# Windows PowerShell does not stop when a native command (aws) fails, even
# with ErrorActionPreference=Stop: without these checks a failed backend
# deploy still printed "DhundhSafe deployed" with a stale/empty API URL.
function Assert-LastExit($What) {
  if ($LASTEXITCODE -ne 0) { throw "$What failed (exit $LASTEXITCODE). Fix the error above and re-run deploy.ps1." }
}
$Identity = aws sts get-caller-identity --output json | ConvertFrom-Json
Assert-LastExit 'aws sts get-caller-identity (is the AWS CLI configured?)'
$AccountId = $Identity.Account
Write-Host "Deploying DhundhSafe to account $AccountId in $Region"
$Bucket = "dhundhsafe-deploy-$AccountId"
$ErrorActionPreference = 'Continue'
aws s3api head-bucket --bucket $Bucket --region $Region 2>$null
$BucketExists = ($LASTEXITCODE -eq 0)
$ErrorActionPreference = 'Stop'
if (-not $BucketExists) { aws s3api create-bucket --bucket $Bucket --region $Region | Out-Null; Assert-LastExit 'create deploy bucket' }
# Private bucket (security checklist): lambda.zip must never be public.
# New buckets default to blocked, but a pre-existing bucket may not.
aws s3api put-public-access-block --bucket $Bucket --region $Region --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true | Out-Null
Assert-LastExit 'block public access on deploy bucket'
if (Test-Path lambda.zip) { Remove-Item lambda.zip -Force }
Compress-Archive -Path aws\lambda\* -DestinationPath lambda.zip -Force
# Timestamped key: overwriting the same lambda.zip key leaves the
# template byte-identical, so CloudFormation reports "no changes" and
# the Lambdas keep running the old code even though the ZIP changed.
# A fresh key changes the template every deploy, forcing the update.
$LambdaKey = "lambda-$(Get-Date -Format 'yyyyMMddHHmmss').zip"
aws s3 cp lambda.zip "s3://$Bucket/$LambdaKey" --region $Region | Out-Null
Assert-LastExit 'upload lambda.zip'
$Template = Get-Content aws\template.yaml -Raw
$Template = $Template -replace 'CodeUri: lambda/', "CodeUri: s3://$Bucket/$LambdaKey"
Set-Content template-deploy.yaml $Template
# CORS lockdown: pass the real site origin so the API only answers
# browsers from this app (plus localhost dev). Look the app up first;
# if it does not exist yet the template default (current live app) is
# used and the next deploy picks up the created app's origin.
$SiteOrigin = 'https://main.d1gs3oi74s3i5a.amplifyapp.com'
$ErrorActionPreference = 'Continue'
$ExistingApps = aws amplify list-apps --max-results 100 --region $Region --output json 2>$null | ConvertFrom-Json
$ErrorActionPreference = 'Stop'
$ExistingApp = $ExistingApps.apps | Where-Object { $_.name -eq 'DhundhSafe' } | Select-Object -First 1
if ($ExistingApp) { $SiteOrigin = "https://main.$($ExistingApp.appId).amplifyapp.com" }
$FallbackOrigin = "https://dhundhsafe-site-$AccountId.s3.$Region.amazonaws.com"
# Optional direct SES alert mail: set DHUNDH_FROM_EMAIL to an SES-verified
# sender email before deploying, e.g.
#   aws ses verify-email-identity --email-address you@example.com --region us-east-1
#   (click the verification link in that inbox, then:)
#   $env:DHUNDH_FROM_EMAIL = 'you@example.com'
$FromEmail = $env:DHUNDH_FROM_EMAIL
$Overrides = "Stage=prod SiteOrigin=$SiteOrigin FallbackOrigin=$FallbackOrigin"
if ($FromEmail) { $Overrides = "$Overrides AlertFromEmail=$FromEmail" }
aws cloudformation deploy --template-file template-deploy.yaml --stack-name $Stack `
  --capabilities CAPABILITY_IAM CAPABILITY_AUTO_EXPAND --region $Region `
  --parameter-overrides $Overrides.Split(' ')
Assert-LastExit 'CloudFormation backend deploy'
$Outputs = aws cloudformation describe-stacks --stack-name $Stack --region $Region `
  --query "Stacks[0].Outputs" --output json | ConvertFrom-Json
Assert-LastExit 'aws cloudformation describe-stacks'
$ApiUrl = ($Outputs | Where-Object { $_.OutputKey -eq 'ApiUrl' }).OutputValue
$WsUrl = ($Outputs | Where-Object { $_.OutputKey -eq 'WebSocketUrl' }).OutputValue
$PatrolTopicArn = ($Outputs | Where-Object { $_.OutputKey -eq 'PatrolTopicArn' }).OutputValue
if (-not $ApiUrl -or -not $WsUrl) { throw 'Stack outputs missing ApiUrl/WebSocketUrl - backend deploy did not finish.' }
Write-Host "API: $ApiUrl"
Write-Host "WebSocket: $WsUrl"
# A WebSocket stage serves a deployment snapshot: CloudFormation only
# creates WsDeployment once, so route/integration changes in a later
# template update would never reach the live stage (the same stale-
# build trap as the timestamped lambda key above, on the WS side).
# Force a fresh deployment of the current API onto the prod stage.
if ($WsUrl -match '^wss://([^.]+)\.execute-api\.') {
  aws apigatewayv2 create-deployment --api-id $Matches[1] --stage-name prod --region $Region | Out-Null
  Assert-LastExit 'WebSocket stage redeploy'
}
# Patrol/alarm alerts publish to PatrolTopic, which has no subscriber
# until the operator adds one. Print/save its ARN here: the README
# tells the operator to subscribe to this output, but nothing else
# in the deploy ever showed it (and there is no console sign-in).
if ($PatrolTopicArn) {
  Write-Host "Patrol topic: $PatrolTopicArn"
  Write-Host 'To receive patrol/alarm alerts, subscribe your email:'
  Write-Host "  aws sns subscribe --topic-arn $PatrolTopicArn --protocol email --notification-endpoint YOUR-EMAIL --region $Region"
}
# Health check with retries: a fresh API can take a few seconds to answer,
# and a slow first response must not abort the frontend deploy.
$Healthy = $false
for ($Try = 1; $Try -le 6 -and -not $Healthy; $Try++) {
  try {
    Invoke-RestMethod "$ApiUrl/api/health" -TimeoutSec 10 | ConvertTo-Json -Compress | Write-Host
    $Healthy = $true
  } catch {
    Write-Host "API not answering yet (try $Try/6), waiting..."
    Start-Sleep -Seconds 3
  }
}
if (-not $Healthy) { Write-Host 'WARNING: API health check did not pass yet - continuing with frontend deploy.' }
if (Test-Path site) { Remove-Item site -Recurse -Force }
New-Item -ItemType Directory site | Out-Null
Copy-Item public\* site -Recurse -Force
"window.DHUNDH_API_URL='$ApiUrl';`nwindow.DHUNDH_WS_URL='$WsUrl';" | Set-Content site\config.js
if (Test-Path site.zip) { Remove-Item site.zip -Force }
Compress-Archive -Path site\* -DestinationPath site.zip -Force
$Apps = aws amplify list-apps --max-results 100 --region $Region --output json | ConvertFrom-Json
Assert-LastExit 'aws amplify list-apps'
$App = $Apps.apps | Where-Object { $_.name -eq 'DhundhSafe' } | Select-Object -First 1
if (-not $App) {
  $ErrorActionPreference = 'Continue'
  $Created = aws amplify create-app --name DhundhSafe --region $Region --output json 2>$null | ConvertFrom-Json
  $ErrorActionPreference = 'Stop'
  if ($Created) { $App = $Created.app }
}
if (-not $App) {
  Write-Host 'Amplify app limit reached - falling back to S3 website hosting.'
  $SiteBucket = "dhundhsafe-site-$AccountId"
  $ErrorActionPreference = 'Continue'
  aws s3api head-bucket --bucket $SiteBucket --region $Region 2>$null
  $SiteExists = ($LASTEXITCODE -eq 0)
  $ErrorActionPreference = 'Stop'
  if (-not $SiteExists) { aws s3api create-bucket --bucket $SiteBucket --region $Region | Out-Null; Assert-LastExit 'create site bucket' }
  # Fallback site bucket must serve the public page, so a read-only
  # bucket policy is required - but ACLs stay blocked and the policy
  # below denies plain HTTP. This bucket only ever holds the static
  # site files (no data); the deploy bucket stays fully private.
  aws s3api put-public-access-block --bucket $SiteBucket --region $Region --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=false,RestrictPublicBuckets=false | Out-Null
  Assert-LastExit 'set public access block on site bucket'
  # no-cache: without it browsers heuristically cache index/game.js and a
  # redeploy keeps showing the old build on the S3 fallback site.
  aws s3 sync .\site "s3://$SiteBucket" --delete --cache-control "no-cache" --region $Region
  Assert-LastExit 'upload site to S3'
  '{"IndexDocument":{"Suffix":"index.html"}}' | Set-Content website.json
  aws s3api put-bucket-website --bucket $SiteBucket --website-configuration file://website.json --region $Region
  Assert-LastExit 'put-bucket-website'
  $Policy = '{"Version":"2012-10-17","Statement":[{"Sid":"PublicRead","Effect":"Allow","Principal":"*","Action":"s3:GetObject","Resource":"arn:aws:s3:::' + $SiteBucket + '/*"},{"Sid":"DenyInsecureTransport","Effect":"Deny","Principal":"*","Action":"s3:*","Resource":["arn:aws:s3:::' + $SiteBucket + '","arn:aws:s3:::' + $SiteBucket + '/*"],"Condition":{"Bool":{"aws:SecureTransport":"false"}}}]}'
  Set-Content policy.json $Policy
  aws s3api put-bucket-policy --bucket $SiteBucket --policy file://policy.json --region $Region
  Assert-LastExit 'put-bucket-policy'
  $SiteUrl = "https://$SiteBucket.s3.$Region.amazonaws.com/index.html"
  Write-Host "DhundhSafe deployed."
  Write-Host "Live site : $SiteUrl"
  Write-Host "API URL   : $ApiUrl"
if ($FromEmail) { Write-Host "Direct alert mail: SES from $FromEmail (verified addresses get fog alerts direct; others use SNS confirm)" }
else { Write-Host "Direct alert mail off: verify a sender (aws ses verify-email-identity), set `$env:DHUNDH_FROM_EMAIL, redeploy - or subscribers tap Confirm subscription" }
  "Live site: $SiteUrl`nAPI URL: $ApiUrl`nWebSocket URL: $WsUrl`nPatrol topic: $PatrolTopicArn" | Set-Content deploy-result.txt
  return
}
$AppId = $App.appId
$Branches = aws amplify list-branches --app-id $AppId --region $Region --output json | ConvertFrom-Json
Assert-LastExit 'aws amplify list-branches'
if (-not ($Branches.branches | Where-Object { $_.branchName -eq 'main' })) {
  aws amplify create-branch --app-id $AppId --branch-name main --region $Region | Out-Null
  Assert-LastExit 'aws amplify create-branch'
}
# Amplify manual deploys ignore amplify.yml customHeaders, and without
# Cache-Control browsers heuristically cache index.html/game.js, so a
# redeploy kept showing the old build (the S3 fallback already sets
# no-cache). Set it on the app; non-fatal if an old CLI rejects it.
# Write the headers YAML to a file and pass file:// - inline multiline
# quoting through Windows PowerShell 5.1 to aws.exe mangles the quotes.
$CustomHeaders = @'
customHeaders:
  - pattern: '**/*'
    headers:
      - key: 'Cache-Control'
        value: 'no-cache'
      - key: 'X-Content-Type-Options'
        value: 'nosniff'
      - key: 'X-Frame-Options'
        value: 'DENY'
      - key: 'Referrer-Policy'
        value: 'strict-origin-when-cross-origin'
      - key: 'Strict-Transport-Security'
        value: 'max-age=31536000; includeSubDomains'
      - key: 'Permissions-Policy'
        value: 'camera=(), microphone=(), geolocation=()'
      - key: 'Content-Security-Policy'
        value: "default-src 'self'; script-src 'self' https://cdnjs.cloudflare.com https://unpkg.com 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https://*.execute-api.us-east-1.amazonaws.com wss://*.execute-api.us-east-1.amazonaws.com https://nominatim.openstreetmap.org https://router.project-osrm.org https://api.open-meteo.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"
'@
Set-Content custom-headers.yaml $CustomHeaders
$ErrorActionPreference = 'Continue'
aws amplify update-app --app-id $AppId --custom-headers file://custom-headers.yaml --region $Region | Out-Null
if ($LASTEXITCODE -ne 0) { Write-Host 'WARNING: could not set Amplify Cache-Control header - hard-refresh (Ctrl+Shift+R) after deploy.' }
$ErrorActionPreference = 'Stop'
$Deployment = aws amplify create-deployment --app-id $AppId --branch-name main --region $Region --output json | ConvertFrom-Json
Assert-LastExit 'aws amplify create-deployment'
Invoke-WebRequest -UseBasicParsing -Method Put -Uri $Deployment.zipUploadUrl -InFile site.zip -ContentType 'application/zip' | Out-Null
aws amplify start-deployment --app-id $AppId --branch-name main --job-id $Deployment.jobId --region $Region | Out-Null
Assert-LastExit 'aws amplify start-deployment'
# start-deployment is async: printing "deployed" before the job finishes
# hid failed Amplify jobs behind a stale/404 site. Wait for the verdict.
$JobStatus = 'PENDING'
for ($Try = 1; $Try -le 36 -and $JobStatus -notin @('SUCCEED','FAILED','CANCELLED'); $Try++) {
  Start-Sleep -Seconds 5
  $ErrorActionPreference = 'Continue'
  $Job = aws amplify get-job --app-id $AppId --branch-name main --job-id $Deployment.jobId --region $Region --output json 2>$null | ConvertFrom-Json
  $JobExit = $LASTEXITCODE
  $ErrorActionPreference = 'Stop'
  if ($JobExit -eq 0 -and $Job.job.summary.status) {
    $JobStatus = $Job.job.summary.status
    Write-Host "Amplify deployment: $JobStatus"
  }
}
if ($JobStatus -ne 'SUCCEED') { throw "Amplify deployment did not succeed (status $JobStatus). Check the Amplify console job $($Deployment.jobId) and re-run deploy.ps1." }
$SiteUrl = "https://main.$AppId.amplifyapp.com"
Write-Host "DhundhSafe deployed."
Write-Host "Live site : $SiteUrl"
Write-Host "API URL   : $ApiUrl"
if ($FromEmail) { Write-Host "Direct alert mail: SES from $FromEmail (verified addresses get fog alerts direct; others use SNS confirm)" }
else { Write-Host "Direct alert mail off: verify a sender (aws ses verify-email-identity), set `$env:DHUNDH_FROM_EMAIL, redeploy - or subscribers tap Confirm subscription" }
"Live site: $SiteUrl`nAPI URL: $ApiUrl`nWebSocket URL: $WsUrl`nPatrol topic: $PatrolTopicArn" | Set-Content deploy-result.txt
