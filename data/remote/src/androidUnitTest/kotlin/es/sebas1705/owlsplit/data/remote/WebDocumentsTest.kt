package es.sebas1705.owlsplit.data.remote

import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.KSerializer
import kotlinx.serialization.descriptors.elementNames
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals

/**
 * The web app (firebase/hosting/js/app) writes the same documents as the apps. Its JS tests keep
 * fixtures/web-docs.json equal to what it builds; here those documents go through the apps' DTOs.
 * Every key of a DTO must be there, and no other.
 */
@OptIn(ExperimentalSerializationApi::class)
class WebDocumentsTest {
    private val docs = Json.parseToJsonElement(
        File("../../firebase/rules-test/fixtures/web-docs.json").readText(),
    ).jsonObject

    private fun <T> decode(serializer: KSerializer<T>, element: JsonElement): T {
        assertEquals(
            serializer.descriptor.elementNames.toSet(),
            element.jsonObject.keys,
            serializer.descriptor.serialName,
        )
        return Json.decodeFromJsonElement(serializer, element)
    }

    private fun doc(name: String) = docs.getValue(name)

    @Test
    fun `group, member and transfer are read by the apps`() {
        assertEquals("Ibiza", decode(GroupDto.serializer(), doc("group")).name)
        assertEquals("ana", decode(MemberDto.serializer(), doc("member")).userUid)
        assertEquals(1_500L, decode(TransferDto.serializer(), doc("transfer")).amountMinor)
    }

    @Test
    fun `a new and an edited expense are read by the apps`() {
        val created = decode(ExpenseDto.serializer(), doc("expense"))
        val edited = decode(ExpenseDto.serializer(), doc("expenseEdited"))
        assertEquals(mapOf("m1" to 2_000L, "m2" to 1_000L), created.payers)
        assertEquals("Supper", edited.title)
        assertEquals(created.createdAt, edited.createdAt)
        assertEquals(created.version + 1, edited.version)
    }

    @Test
    fun `history entries and the invite are read by the apps`() {
        val entries = doc("changelog").jsonArray.map { decode(ChangeLogDto.serializer(), it) }
        assertEquals(listOf("title"), entries[2].diff.map { it.field })
        assertEquals("g1", decode(InviteDto.serializer(), doc("invite")).groupId)
    }

    @Test
    fun `the profile is read by the apps`() {
        // UserDto is what they write (server time, never null); UserReadDto is what they read back.
        val user = doc("user").jsonObject
        assertEquals(UserDto.serializer().descriptor.elementNames.toSet(), user.keys)
        val read = Json { ignoreUnknownKeys = true }.decodeFromJsonElement(UserReadDto.serializer(), user)
        assertEquals("Ana", read.displayName)
    }
}
