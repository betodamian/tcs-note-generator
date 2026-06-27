// Constants
const LOCATION_ID = "us-central1";
const SERVICE_ACCOUNT_FILE = "service-account.json";

// Cache the credentials so the file is only read once per page load.
let cachedServiceAccount = null;

// Loads the Google Cloud service account credentials.
// The credentials live in a separate file (service-account.json) that is
// gitignored, so no secrets are committed to source control. Copy
// service-account.example.json to service-account.json and fill in your own
// values to use the extension.
async function loadServiceAccount() {
  if (cachedServiceAccount) {
    return cachedServiceAccount;
  }

  const response = await fetch(chrome.runtime.getURL(SERVICE_ACCOUNT_FILE));
  if (!response.ok) {
    throw new Error(
      "Could not load service-account.json. Copy service-account.example.json " +
      "and fill it in with your own Google Cloud credentials."
    );
  }

  cachedServiceAccount = await response.json();
  return cachedServiceAccount;
}

// Helper function to convert PEM to ArrayBuffer
function pemToArrayBuffer(pem) {
  const b64 = pem
      .replace(/-----BEGIN PRIVATE KEY-----/g, "")
      .replace(/-----END PRIVATE KEY-----/g, "")
      .replace(/\n/g, "");
  const binaryString = atob(b64);
  const binaryLength = binaryString.length;
  const bytes = new Uint8Array(binaryLength);
  for (let i = 0; i < binaryLength; i++) {
      bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes.buffer;
}

// Utility function to generate an access token from the service account
async function getServiceAccountToken(key) {
  try {
      const jwtHeader = {
          alg: "RS256",
          typ: "JWT"
      };
      const jwtPayload = {
          iss: key.client_email,
          scope: "https://www.googleapis.com/auth/cloud-platform",
          aud: "https://oauth2.googleapis.com/token",
          exp: Math.floor(Date.now() / 1000) + 3600, // Token valid for 1 hour
          iat: Math.floor(Date.now() / 1000)
      };

      const base64Header = btoa(JSON.stringify(jwtHeader));
      const base64Payload = btoa(JSON.stringify(jwtPayload));

      // Convert the PEM private key to ArrayBuffer
      const privateKeyArrayBuffer = pemToArrayBuffer(key.private_key);

      const cryptoKey = await crypto.subtle.importKey(
          "pkcs8", // Import the private key as PKCS#8
          privateKeyArrayBuffer,
          { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
          false,
          ["sign"]
      );

      const signature = await crypto.subtle.sign(
          { name: "RSASSA-PKCS1-v1_5" },
          cryptoKey,
          new TextEncoder().encode(`${base64Header}.${base64Payload}`)
      );

      const jwt = `${base64Header}.${base64Payload}.${btoa(
          String.fromCharCode(...new Uint8Array(signature))
      )}`;

      const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
              grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
              assertion: jwt
          })
      });

      const data = await tokenResponse.json();
      if (!data.access_token) {
          throw new Error("Failed to generate access token.");
      }

      return data.access_token;
  } catch (error) {
      console.error("Error in getServiceAccountToken:", error);
      throw error;
  }
}

function getAIModel() {
  const modelDropdown = document.getElementById("geminiModel");
  if (modelDropdown) {
      return modelDropdown.value.trim();
  }
  console.error("Model dropdown not found.");
  return "No model selected";
}

function startingInfo() {
  const nameElement = document.querySelector("div[style*='width:100%'][style*='max-width:300px'] span[style*='color:#00aa00']");
  const projectElement = document.querySelector("input[name='appname']");
  const languageElement = document.querySelector("select[name='language']");
  const otherLanguageElement = document.querySelector("input[name='otherlang']");
  const overrideElement = document.getElementById("override");

  let studentName = "Student's name could not be found";
  let currentProject = "current project could not be found";
  let codingLanguage = "a language could not be determined";

  const overrideValue = overrideElement ? overrideElement.value.trim() : "";

  if (nameElement) {
      studentName = nameElement.textContent.trim().split(" ")[0];
  }

  if (!overrideValue){
    if (projectElement) {
        currentProject = projectElement.value.trim();
    }

    if (languageElement) {
        const selectedLanguage = languageElement.value.trim();
        if (selectedLanguage === "Other" && otherLanguageElement) {
            codingLanguage = otherLanguageElement.value.trim();
        } else {
            codingLanguage = selectedLanguage;
        }
    }
  }

  if (overrideValue) {
      return `the student's name is ${studentName}. the student's working on the project ${overrideValue}.`;
  }

  return `the student's name is ${studentName}. the student's current project is ${currentProject}. the project is in ${codingLanguage}.`;
}

// Main function to generate the AI response
async function generateResponse(instructions_file, insert_function) {

    const generateButton = document.getElementById("generateBtn");
    const userPrompt = document.getElementById("aiPrompt").value.trim();

    if (!userPrompt) {
        alert("Please enter something!");
        return;
    }

    try {

        if (generateButton) {
          generateButton.textContent = "Generating...";
          generateButton.disabled = true;
        }

        const serviceAccount = await loadServiceAccount(); // Load credentials
        const accessToken = await getServiceAccountToken(serviceAccount); // Fetch token

        // Fetch instructions
        const instructionsResponse = await fetch(chrome.runtime.getURL(instructions_file));
        const instructions = await instructionsResponse.text();

        const payload = {
            contents: [
                { role: "user", parts: [{ text: instructions.trim() + "\n\n" + startingInfo() + userPrompt }] }
            ],
            generationConfig: {
                responseModalities: ["TEXT"],
                temperature: 1,
                maxOutputTokens: 8192,
                topP: 0.95
            }
        };

        // Send API request

        const MODEL_ID = getAIModel()
        const PROJECT_ID = serviceAccount.project_id;
        const API_ENDPOINT = `https://${LOCATION_ID}-aiplatform.googleapis.com/v1/projects/${PROJECT_ID}/locations/${LOCATION_ID}/publishers/google/models/${MODEL_ID}:streamGenerateContent`;

        const response = await fetch(API_ENDPOINT, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${accessToken}`
            },
            body: JSON.stringify(payload)
        });

        if (!response.ok) {
            throw new Error(`API error: ${response.statusText}`);
        }

        const data = await response.json();
        console.log(data);
        let aiResponse = "";

        data.forEach((entry) => {
            if (entry.candidates) {
                entry.candidates.forEach((candidate) => {
                    const parts = candidate.content?.parts || [];
                    parts.forEach((part) => {
                        aiResponse += part.text;
                    });
                });
            }
        });

        insert_function(aiResponse.trim() || "No response received.");
    } catch (error) {
        console.error("Error generating response:", error);
        alert("An error occurred while generating the response.");
    } finally{
      if (generateButton) {
        generateButton.textContent = "Generate";
        generateButton.disabled = false;
      }
    }
}

function insertIntoSummary(response) {
    const iframe = document.querySelector("iframe");
    if (iframe) {
        const iframeDoc = iframe.contentDocument || iframe.contentWindow.document;
        const targetParagraph = iframeDoc.querySelector("body#tinymce p");
        if (targetParagraph) {
            targetParagraph.textContent = response; // Insert the response into the paragraph
            return true; // Success
        } else {
            console.error("Target paragraph not found inside iframe.");
        }
    } else {
        console.error("Iframe not found on the page.");
    }
    return false; // Failure
}

function insertIntoHomework(response) {
  try {
      // Find the homework text box
      const homeworkTextBox = document.querySelector("textarea[name='homework']");
      
      if (homeworkTextBox) {
          // Insert the response text into the text box
          homeworkTextBox.value = response;
          
          // Optionally, trigger an input event to simulate user interaction
          const inputEvent = new Event("input", { bubbles: true });
          homeworkTextBox.dispatchEvent(inputEvent);
          
          console.log("Response inserted into the homework text box.");
      } else {
          console.error("Homework text box not found.");
      }
  } catch (error) {
      console.error("Error inserting response into homework text box:", error);
  }
}

// Function to inject the UI into the webpage
async function injectUI() {
    try {
        // Fetch the window.html file and insert it into the DOM
        const response = await fetch(chrome.runtime.getURL("window.html"));
        const htmlContent = await response.text();

        const container = document.createElement("div");
        container.innerHTML = htmlContent;
        container.id = "cornerWindow"
        document.body.appendChild(container);

        console.log("UI Injected!");

        // Add event listener to the button
        document.getElementById("generateBtn").addEventListener("click", function() {
          generateResponse("instructions_summary.txt", insertIntoSummary);
          generateResponse("instructions_homework.txt", insertIntoHomework);
        });

         // Add Minimize Button Event
         const minimizeBtn = document.getElementById("minimizeBtn");
         if (minimizeBtn) {
             minimizeBtn.addEventListener("click", function() {
                 const cornerWindow = document.getElementById("cornerWindow");
                 if (cornerWindow) {
                     cornerWindow.style.display = "none"; // Hides the window
                 }
             });
         }

        // Add hotkey to restore the corner window

        document.addEventListener("keydown", (event) => {
            if (event.ctrlKey && event.shiftKey && event.key === "U") {
                const cornerWindow = document.getElementById("cornerWindow");
                if (cornerWindow) {
                    cornerWindow.style.display = "block"; // Show the window again
                }
            }
        });

        // Add event listener for Enter key after UI is injected
        const textarea = document.getElementById("aiPrompt");
        const submitButton = document.getElementById("generateBtn");

        if (textarea && submitButton) {
            console.log("Textarea and button found!");

            textarea.addEventListener("keydown", (event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault(); // Prevent a new line
                    console.log("Enter key pressed! Submitting...");
                    if (submitButton.disabled === false){
                      submitButton.click(); // Trigger button click 
                    }
                }
            });
        } else {
            console.error("Textarea or button not found after injection!");
        }
    } catch (error) {
        console.error("Error injecting UI:", error);
    }
}

// Inject the UI when the content script runs
injectUI();
