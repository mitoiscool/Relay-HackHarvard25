For the MFA, you could automatically verify users with the script.

Is it a bad idea to send their card info over to our server? Probably

Maybe hash the card info on the clientside then send to the server for comparison

Stored, trusted users on the server will have their payment info hash linked to them

Relay - Protecting merchants and customers

Merchants can be protected from reduced fraud and chargebacks, knowing their customers intend to buy their products and are not fraudulent

Customers can be protected by having all purchases on their card through trusted
services be locked behind 2fa. If a purchase goes over a threshold that they configure, the payment can be held until the input a correct 2fa code.

Merchants can customize these thresholds as well as customers. If customers are marked as high-risk due to geographic location/vpn/whatnot, they can be forced to verify through Relay before vending

End impl: add a "protected by Relay" section on the checkout screen. Vendors can have multiple levels; Relay-enabled, or alternatively, Relay-Enforced, meaning users are required to go through relay on every purchase. This could help with gradient adoption.

If everybody adopts Relay, being a centralized system, it could have the potential to stop credit card fraud entirely. Furthermore, to be Relay-verified, stores would need to be vetted by Relay to add another degree of assurance for customers. If customers see a relay-protected storefront, they can know with confidence that their data is not being skimmed through some sort of client-sided protection. 


SO what do we need to build:

Developer/Store Owner Dashboard:

Allows creation of a "Shop". Shops have public keys that allows the client SDK to connect with it.

